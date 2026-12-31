<?php

namespace App\Services\Report;

use App\Auth\AdminContext;
use App\Exceptions\AppException;
use App\Models\Organization;
use App\Models\ReportImport;
use App\Services\Campaign\DynamicCsvFile;
use App\Services\Platform\AuditLogger;
use App\Services\Platform\SettingsService;
use App\Services\Sms\MessageSegmentCalculator;
use App\Services\Sms\SmsCostCalculator;
use App\Services\Wallet\WalletService;
use App\Support\Csv;
use App\Support\Dhaka;
use App\Support\ErrorCode;
use App\Support\Money;
use App\Support\Phone;
use Carbon\CarbonImmutable;
use DateTimeImmutable;
use DateTimeZone;
use Generator;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\UploadedFile;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

/**
 * Report import (docs/24-report-import.md). A super admin uploads a CSV of SMS that were sent
 * outside this platform (another panel, the provider portal) and imports it into one customer's
 * message log, so the customer sees them in Reports, the message log and exports.
 *
 *  - Rows become messages with source IMPORT and a final status (DELIVERED, SUBMITTED, FAILED,
 *    REJECTED or EXPIRED). QUEUED is never written, so the worker can never send an imported row.
 *  - Segments per row: the "SEGMENT" column when given, else calculated from the message.
 *  - Cost per row: the "Cost" column when given, else segments × the customer's plan rate (failed
 *    rows cost nothing while the SMS policy refunds failed messages).
 *  - With "charge wallet", the total is debited from the customer's wallet once, as one SMS_CHARGE
 *    transaction referencing the import, in the same database transaction as the inserts: either
 *    everything is imported and charged, or nothing is.
 *  - Files are read row by row (up to 50 MB / 200,000 rows), so memory use does not depend on size.
 *  - The same file (SHA-256) can be imported into the same customer only once.
 */
class ReportImportService
{
    private const MAX_BODY_CHARS = 2000;

    private const PREVIEW_ROWS = 20;

    private const MAX_ERRORS = 100;

    private const CHUNK = 500;

    private const MAX_SEGMENTS = 50;

    /** Template / canonical columns → accepted header aliases (compared lower-case, spaces/_/- removed). */
    private const COLUMNS = [
        'sender' => ['senderid', 'sender', 'mask', 'masking', 'from', 'senderidmask'],
        'phone' => ['mobilenumber', 'mobile', 'phone', 'phonenumber', 'number', 'recipient', 'recipientnumber', 'receipientnumber', 'recepientnumber', 'receipient', 'to', 'msisdn', 'mobileno', 'contact'],
        'message' => ['message', 'sms', 'smstext', 'text', 'body', 'content', 'messagetext'],
        'sentAt' => ['sentat', 'senttime', 'time', 'date', 'datetime', 'sentdate', 'createdat', 'submittime', 'sendtime'],
        'status' => ['status', 'deliverystatus', 'dlrstatus', 'dlr'],
        'format' => ['messageformat', 'format', 'encoding', 'messagetype'],
        'tag' => ['tag', 'tags'],
        'segment' => ['segment', 'segments', 'parts', 'smscount', 'smsparts'],
        'smsType' => ['smstype', 'type', 'category'],
        'deliveredAt' => ['deliveredat', 'deliverytime', 'delivereddate'],
        'error' => ['error', 'errorreason', 'reason', 'failurereason', 'remarks', 'remark'],
        'reference' => ['reference', 'ref', 'clientreference', 'referenceid'],
        'cost' => ['cost', 'costbdt', 'price', 'charge', 'amount'],
    ];

    private const REQUIRED = ['sender' => 'SENDER ID', 'phone' => 'RECIPIENT NUMBER', 'message' => 'MESSAGE', 'sentAt' => 'DATETIME'];

    private const STATUS_ALIASES = [
        'DELIVERED' => ['delivered', 'deliver', 'success', 'successful', 'succeeded', 'delivrd', 'ok', 'done', 'complete', 'completed'],
        'SUBMITTED' => ['sent', 'submitted', 'accepted', 'pending', 'enroute', 'processing', 'submit'],
        'FAILED' => ['failed', 'fail', 'failure', 'undelivered', 'undeliverable', 'undeliv', 'error', 'unsuccessful'],
        'REJECTED' => ['rejected', 'reject', 'rejectd', 'blocked', 'dnd'],
        'EXPIRED' => ['expired', 'expire', 'timeout'],
    ];

    private const NOT_BILLED_WHEN_REFUNDING = ['FAILED', 'REJECTED', 'EXPIRED'];

    private const DATE_FORMATS = [
        'Y-m-d H:i:s', 'Y-m-d H:i', 'Y-m-d g:i:s A', 'Y-m-d g:i A', 'Y-m-d',
        'Y/m/d H:i:s', 'Y/m/d H:i', 'Y/m/d g:i:s A', 'Y/m/d g:i A', 'Y/m/d',
        'd/m/Y H:i:s', 'd/m/Y H:i', 'd/m/Y g:i:s A', 'd/m/Y g:i A', 'd/m/Y',
        'd-m-Y H:i:s', 'd-m-Y H:i', 'd-m-Y g:i:s A', 'd-m-Y g:i A', 'd-m-Y',
        'd.m.Y H:i:s', 'd.m.Y H:i', 'd.m.Y',
        'd M Y H:i:s', 'd M Y H:i', 'd M Y g:i A', 'd M Y', 'd-M-Y H:i', 'd-M-Y', 'M d Y H:i', 'M d Y g:i A',
    ];

    public function __construct(
        private readonly SettingsService $settings,
        private readonly SmsCostCalculator $pricing,
        private readonly WalletService $wallet,
        private readonly AuditLogger $audit,
    ) {}

    // ─── Template ───

    /** Sample CSV (UTF-8 with BOM, so Excel shows Bangla correctly). */
    public static function templateCsv(): string
    {
        return Csv::bom()
            .Csv::line(['DATETIME', 'RECIPIENT NUMBER', 'MESSAGE FORMAT', 'TAG', 'SENDER ID', 'SEGMENT', 'STATUS', 'MESSAGE'])
            .Csv::line(['2026-11-20 10:15:00', '01712345678', 'Text', 'Transactional', 'SMSFLOW', '1', 'Delivered', 'Your OTP is 482913. It expires in 5 minutes.'])
            .Csv::line(['20/11/2026 4:30 PM', '01812345678', 'Text', 'Promotional', '8809601000000', '1', 'Delivered', 'Eid offer: 20% off all items until Friday.'])
            .Csv::line(['2026-11-21 09:00', '01912345678', 'Unicode', 'Transactional', 'SMSFLOW', '1', 'Failed', 'আপনার অর্ডার পাঠানো হয়েছে। ধন্যবাদ।'])
            .Csv::line(['2026-11-21 11:45', '01512345678', 'Text', '', 'SMSFLOW', '', 'Sent', 'Your invoice INV-204 is due on 30 Nov.']);
    }

    // ─── Preview / import ───

    /** Validates the file against the customer and returns totals, sample rows and per-row problems. Writes nothing. */
    public function preview(string $organizationId, UploadedFile $file): array
    {
        $org = $this->organization($organizationId);
        ['stream' => $stream, 'name' => $name, 'sha' => $sha] = $this->openFile($file);
        $rows = [];
        $result = $this->evaluate($org, $stream, function (array $row) use (&$rows) {
            if (count($rows) < self::PREVIEW_ROWS) {
                $rows[] = $row;
            }
        });
        $previous = $this->previousImport($org->id, $sha);
        $balance = $this->wallet->balance($org->id);

        return $this->summary($result, $name) + [
            'organization' => ['id' => $org->id, 'name' => $org->name],
            'balance' => Money::round($balance, 2),
            'sufficientBalance' => Money::cmp($balance, $result['totalCost']) >= 0,
            'alreadyImported' => $previous ? ['id' => $previous->id, 'createdAt' => Dhaka::iso($previous->createdAt), 'importedCount' => $previous->importedCount] : null,
            'rows' => $rows,
        ];
    }

    /**
     * Imports the valid rows (invalid ones are skipped and counted) and, when $charge is true,
     * debits the total from the wallet in the same transaction.
     *
     * @return array{import: ReportImport, summary: array<string, mixed>}
     */
    public function import(AdminContext $admin, string $organizationId, UploadedFile $file, bool $charge, ?string $note): array
    {
        $org = $this->organization($organizationId);
        ['stream' => $stream, 'name' => $name, 'sha' => $sha] = $this->openFile($file);
        if ($prev = $this->previousImport($org->id, $sha)) {
            throw new AppException(ErrorCode::CONFLICT, 'This file was already imported for this customer on '.Dhaka::iso($prev->createdAt).'.', ['importId' => $prev->id]);
        }
        if ($charge) {
            $this->wallet->ensureWallet($org->id);
        }

        $id = (string) Str::uuid();
        try {
            [$import, $result] = DB::transaction(function () use ($admin, $org, $stream, $id, $name, $sha, $charge, $note) {
                // First, so that the same file being imported twice at once is refused before any work.
                $import = new ReportImport;
                $import->forceFill([
                    'id' => $id, 'organizationId' => $org->id, 'createdById' => $admin->userId, 'fileName' => $name, 'fileSha256' => $sha,
                    'charged' => false, 'note' => $note !== null && $note !== '' ? mb_substr($note, 0, 500) : null,
                ])->save();

                $batch = [];
                $result = $this->evaluate($org, $stream, function (array $row) use (&$batch, $org, $id) {
                    $batch[] = $row;
                    if (count($batch) >= self::CHUNK) {
                        $this->insertMessages($org->id, $id, $batch);
                        $batch = [];
                    }
                });
                if ($result['valid'] === 0) {
                    throw new AppException(ErrorCode::VALIDATION_ERROR, 'No row in this file can be imported. Fix the problems shown in the preview and try again.', ['field' => 'file']);
                }
                if ($batch) {
                    $this->insertMessages($org->id, $id, $batch);
                }
                $import->forceFill([
                    'rowCount' => $result['rowCount'], 'importedCount' => $result['valid'], 'skippedCount' => $result['skipped'],
                    'segments' => $result['segments'], 'totalCost' => $result['totalCost'],
                    'firstSentAt' => $result['firstSentAt'], 'lastSentAt' => $result['lastSentAt'],
                ])->save();

                $charge = $charge && Money::isPositive($result['totalCost']);
                if ($charge) {
                    $this->wallet->lock($org->id);
                    $tx = $this->wallet->debit([
                        'organizationId' => $org->id, 'amount' => $result['totalCost'], 'reason' => 'SMS_CHARGE',
                        'description' => "Imported SMS report: {$result['valid']} messages ({$name})",
                        'referenceType' => 'report_import', 'referenceId' => $id, 'createdById' => $admin->userId,
                    ]);
                    $import->forceFill(['charged' => true, 'walletTransactionId' => $tx->id])->save();
                }

                $this->audit->log('admin.report.import', $admin->actor(), $org->id, 'report_import', $id, [
                    'fileName' => $name, 'rows' => $result['rowCount'], 'imported' => $result['valid'], 'skipped' => $result['skipped'],
                    'totalCost' => $result['totalCost'], 'charged' => $charge,
                ], $admin->ip, $admin->userAgent);

                return [$import, $result];
            });
        } catch (UniqueConstraintViolationException) {
            throw new AppException(ErrorCode::CONFLICT, 'This file was already imported for this customer.');
        }

        return ['import' => $import->fresh(['organization:id,name', 'createdBy:id,name']), 'summary' => $this->summary($result, $name)];
    }

    /** Imports, newest first (optionally one customer). */
    public function list(?string $organizationId, int $page): LengthAwarePaginator
    {
        return ReportImport::query()
            ->with(['organization:id,name', 'createdBy:id,name'])
            ->when($organizationId, fn ($q) => $q->where('organizationId', $organizationId))
            ->orderByDesc('createdAt')
            ->paginate(25, ['*'], 'page', $page);
    }

    // ─── Internals ───

    private function organization(string $id): Organization
    {
        return Organization::query()->find($id, ['id', 'name', 'pricingPlanId'])
            ?? throw new AppException(ErrorCode::NOT_FOUND, 'Customer not found.', ['field' => 'organizationId']);
    }

    private function previousImport(string $organizationId, string $sha): ?ReportImport
    {
        return ReportImport::query()->where('organizationId', $organizationId)->where('fileSha256', $sha)->first();
    }

    /**
     * Checks the upload and opens it after the byte order mark, which is not part of the fingerprint.
     *
     * @return array{stream: resource, name: string, sha: string}
     */
    private function openFile(UploadedFile $file): array
    {
        $name = mb_substr(preg_replace('/[^\w.\- ]+/u', '_', $file->getClientOriginalName()) ?? 'report.csv', 0, 150);
        if (! in_array(strtolower($file->getClientOriginalExtension()), ['csv', 'txt'], true)) {
            throw new AppException(ErrorCode::VALIDATION_ERROR, 'Upload a .csv file (Excel: File → Save As → CSV UTF-8).', ['field' => 'file']);
        }
        $size = (int) $file->getSize();
        if ($size === 0) {
            throw new AppException(ErrorCode::VALIDATION_ERROR, 'The file is empty.', ['field' => 'file']);
        }
        if ($size > (int) config('smsflow.uploads.csv_max_bytes')) {
            throw new AppException(ErrorCode::VALIDATION_ERROR, 'CSV files must be at most '.(int) (config('smsflow.uploads.csv_max_bytes') / 1048576).' MB.', ['field' => 'file']);
        }
        $fh = fopen($file->getRealPath(), 'rb');
        DynamicCsvFile::assertUtf8Text($fh);
        $start = fread($fh, 3) === "\xEF\xBB\xBF" ? 3 : 0;
        fseek($fh, $start);
        $hash = hash_init('sha256');
        hash_update_stream($hash, $fh);
        fseek($fh, $start);

        return ['stream' => $fh, 'name' => $name, 'sha' => hash_final($hash)];
    }

    /**
     * Parses and validates every row, passing each valid one to $onRow.
     *
     * @param  resource  $stream
     * @param  callable(array<string, mixed>): void  $onRow
     * @return array{columns: array<string, string>, rowCount: int, valid: int, skipped: int, segments: int, totalCost: string, billable: int,
     *   byStatus: array<string, int>, firstSentAt: ?CarbonImmutable, lastSentAt: ?CarbonImmutable, errors: list<array{line: int, reason: string}>}
     */
    private function evaluate(Organization $org, $stream, callable $onRow): array
    {
        $lines = $this->rows($stream);
        $columns = $this->mapColumns($lines->current());
        $lines->next();
        $policy = $this->settings->smsPolicy();
        $refundFailed = (bool) ($policy['refundFailedMessages'] ?? true);
        $plan = $this->pricing->planFor($org->id);
        $rates = [];
        $latest = Dhaka::now()->addMinutes(10);
        $earliest = CarbonImmutable::create(2000, 1, 1, 0, 0, 0, 'UTC');

        $errors = $byStatus = [];
        $rowCount = $valid = 0;
        $segmentsTotal = $billable = 0;
        $total = '0';
        $first = $last = null;
        $skipped = 0;

        for (; $lines->valid(); $lines->next()) {
            ['line' => $line, 'cells' => $cells] = $lines->current();
            $rowCount++;
            $get = fn (string $key) => isset($columns[$key]) ? Csv::unescapeCell(trim((string) ($cells[$columns[$key]] ?? ''))) : '';
            try {
                $sender = $get('sender');
                if ($sender === '') {
                    throw new RowError('Sender ID is empty');
                }
                if (mb_strlen($sender) > 20) {
                    throw new RowError('Sender ID is longer than 20 characters');
                }
                $to = Phone::normalize($get('phone'));
                if ($to === null) {
                    throw new RowError('Mobile number "'.mb_substr($get('phone'), 0, 20).'" is not a valid Bangladesh mobile number');
                }
                $body = preg_replace('/\r\n?/', "\n", $get('message')) ?? '';
                $body = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]+/u', ' ', $body) ?? '';
                if (trim($body) === '') {
                    throw new RowError('Message is empty');
                }
                if (mb_strlen($body) > self::MAX_BODY_CHARS) {
                    throw new RowError('Message is longer than '.self::MAX_BODY_CHARS.' characters');
                }
                $sentAt = self::parseTime($get('sentAt'));
                if ($sentAt === null) {
                    throw new RowError('DATETIME "'.mb_substr($get('sentAt'), 0, 30).'" is not a date and time (use YYYY-MM-DD HH:MM)');
                }
                if ($sentAt->greaterThan($latest) || $sentAt->lessThan($earliest)) {
                    throw new RowError('DATETIME is in the future or before 2000');
                }
                $status = self::parseStatus($get('status'));
                if ($status === null) {
                    throw new RowError('Status "'.mb_substr($get('status'), 0, 20).'" is not one of Delivered, Sent, Failed, Rejected, Expired');
                }
                // The tag names the SMS type ("Transactional"); any other tag is kept as the reference.
                $tag = $get('tag');
                $tagType = self::parseTagType($tag);
                $smsType = self::parseSmsType($get('smsType') !== '' ? $get('smsType') : (string) $tagType);
                if ($smsType === null) {
                    throw new RowError('SMS Type "'.mb_substr($get('smsType'), 0, 20).'" is not Transactional or Promotional');
                }
                $deliveredAt = null;
                if ($status === 'DELIVERED') {
                    $deliveredAt = $get('deliveredAt') !== '' ? self::parseTime($get('deliveredAt')) : $sentAt;
                    if ($deliveredAt === null) {
                        throw new RowError('Delivered At "'.mb_substr($get('deliveredAt'), 0, 30).'" is not a date and time');
                    }
                    if ($deliveredAt->lessThan($sentAt)) {
                        $deliveredAt = $sentAt;
                    }
                }
                $senderType = preg_match('/^\+?\d+$/', $sender) ? 'NON_MASKING' : 'MASKING';
                $seg = MessageSegmentCalculator::calculate($body, $policy['segmentation']);
                $encoding = $seg['encoding'];
                $segments = max(1, $seg['segments']);
                if ($encoding === 'GSM7' && preg_match('/^(unicode|ucs-?2|utf-?16|bangla|bengali)$/i', $get('format'))) {
                    // Sent as Unicode although the text did not need it: Unicode lengths apply.
                    $encoding = 'UCS2';
                    $limits = $policy['segmentation']['ucs2'];
                    $length = mb_strlen($body);
                    $segments = $length <= $limits['single'] ? 1 : (int) ceil($length / $limits['multipart']);
                }
                if (($given = $get('segment')) !== '') {
                    if (! ctype_digit($given) || (int) $given < 1 || (int) $given > self::MAX_SEGMENTS) {
                        throw new RowError('SEGMENT "'.mb_substr($given, 0, 20).'" is not a whole number from 1 to '.self::MAX_SEGMENTS);
                    }
                    $segments = (int) $given;
                }
                $rate = $rates["{$smsType}|{$senderType}"] ??= SmsCostCalculator::rateFor($plan, $smsType, $senderType);

                $costCell = str_replace([',', '৳', 'BDT', 'Tk', 'tk', ' '], '', $get('cost'));
                if ($costCell !== '') {
                    if (! is_numeric($costCell) || (float) $costCell < 0 || (float) $costCell > 10000) {
                        throw new RowError('Cost "'.mb_substr($get('cost'), 0, 20).'" is not an amount in BDT');
                    }
                    $cost = Money::round($costCell, 4);
                } elseif ($refundFailed && in_array($status, self::NOT_BILLED_WHEN_REFUNDING, true)) {
                    $cost = '0.0000';
                } else {
                    $cost = SmsCostCalculator::messageCost($segments, 1, $rate);
                }

                $reference = mb_substr($get('reference') !== '' ? $get('reference') : ($tagType === null ? $tag : ''), 0, 255);
                $error = mb_substr($get('error'), 0, 500);
                $row = [
                    'line' => $line, 'to' => $to, 'operator' => Phone::operator($to), 'senderValue' => $sender, 'senderType' => $senderType,
                    'smsType' => $smsType, 'body' => $body, 'encoding' => $encoding, 'segments' => $segments, 'unitPrice' => $rate, 'cost' => $cost,
                    'status' => $status, 'sentAt' => Dhaka::iso($sentAt), 'deliveredAt' => $deliveredAt ? Dhaka::iso($deliveredAt) : null,
                    'errorMessage' => $error !== '' ? $error : null, 'clientReference' => $reference !== '' ? $reference : null,
                ];
                $valid++;
                $byStatus[$status] = ($byStatus[$status] ?? 0) + 1;
                $segmentsTotal += $segments;
                $total = Money::add($total, $cost);
                $billable += Money::isPositive($cost) ? 1 : 0;
                $first = $first === null || $sentAt->lessThan($first) ? $sentAt : $first;
                $last = $last === null || $sentAt->greaterThan($last) ? $sentAt : $last;
            } catch (RowError $e) {
                $row = null;
                $skipped++;
                if (count($errors) < self::MAX_ERRORS) {
                    $errors[] = ['line' => $line, 'reason' => $e->getMessage()];
                }
            }
            if ($row !== null) {
                $onRow($row);
            }
        }
        if ($rowCount === 0) {
            throw new AppException(ErrorCode::VALIDATION_ERROR, 'The file has a header row but no data rows.', ['field' => 'file']);
        }

        return [
            'columns' => $columns, 'rowCount' => $rowCount, 'valid' => $valid, 'skipped' => $skipped, 'segments' => $segmentsTotal,
            'totalCost' => Money::round($total, 4), 'billable' => $billable, 'byStatus' => $byStatus, 'firstSentAt' => $first, 'lastSentAt' => $last,
            'errors' => $errors,
        ];
    }

    /** @return array<string, mixed> */
    private function summary(array $r, string $name): array
    {
        return [
            'fileName' => $name,
            'columns' => $r['columns'],
            'rowCount' => $r['rowCount'],
            'valid' => $r['valid'],
            'skipped' => $r['skipped'],
            'segments' => $r['segments'],
            'billable' => $r['billable'],
            'totalCost' => Money::round($r['totalCost'], 2),
            'byStatus' => (object) $r['byStatus'],
            'firstSentAt' => $r['firstSentAt'] ? Dhaka::iso($r['firstSentAt']) : null,
            'lastSentAt' => $r['lastSentAt'] ? Dhaka::iso($r['lastSentAt']) : null,
            'errors' => $r['errors'],
        ];
    }

    /** @param list<array<string, mixed>> $rows */
    private function insertMessages(string $organizationId, string $importId, array $rows): void
    {
        $now = now()->format('Y-m-d H:i:s.v');
        $fmt = fn (?string $iso) => $iso === null ? null : CarbonImmutable::parse($iso)->utc()->format('Y-m-d H:i:s.v');
        foreach (array_chunk($rows, self::CHUNK) as $chunk) {
            $messages = $events = [];
            foreach ($chunk as $r) {
                $id = (string) Str::uuid();
                $sent = $fmt($r['sentAt']);
                $final = in_array($r['status'], ['FAILED', 'REJECTED', 'EXPIRED'], true);
                $messages[] = [
                    'id' => $id, 'organizationId' => $organizationId, 'campaignId' => null, 'apiKeyId' => null, 'source' => 'IMPORT',
                    'to' => $r['to'], 'operator' => $r['operator'], 'senderValue' => $r['senderValue'], 'senderType' => $r['senderType'],
                    'smsType' => $r['smsType'], 'body' => $r['body'], 'encoding' => $r['encoding'], 'segments' => $r['segments'],
                    'unitPrice' => $r['unitPrice'], 'cost' => $r['cost'], 'status' => $r['status'], 'provider' => null,
                    'providerMessageId' => null, 'errorCode' => null, 'errorMessage' => $r['errorMessage'], 'clientReference' => $r['clientReference'],
                    'attempts' => 1, 'nextAttemptAt' => null, 'lockedUntil' => null, 'queuedAt' => $sent, 'submittedAt' => $sent,
                    'deliveredAt' => $fmt($r['deliveredAt']), 'failedAt' => $final ? $sent : null, 'refundedAt' => null,
                    'createdAt' => $sent, 'updatedAt' => $now,
                ];
                $events[] = [
                    'id' => (string) Str::uuid(), 'messageId' => $id, 'status' => $r['status'], 'providerStatus' => null,
                    'description' => "Imported from report (import {$importId}, line {$r['line']})", 'source' => 'SYSTEM',
                    'dedupeKey' => "import:{$id}", 'payload' => null, 'occurredAt' => $fmt($r['deliveredAt']) ?? $sent, 'receivedAt' => $now,
                ];
            }
            DB::table('messages')->insert($messages);
            DB::table('message_events')->insert($events);
        }
    }

    /**
     * Reads the CSV one row at a time: the header names first, then each data row keyed by header.
     * Delimiter , ; or tab (from the header line); quoted fields may contain newlines; empty rows
     * are skipped.
     *
     * @param  resource  $fh
     * @return Generator<int, list<string>|array{line: int, cells: array<string, string>}>
     */
    private function rows($fh): Generator
    {
        $maxRows = (int) config('smsflow.uploads.csv_max_rows');
        $start = ftell($fh);
        $firstLine = (string) fgets($fh);
        fseek($fh, $start);
        $counts = [',' => substr_count($firstLine, ','), ';' => substr_count($firstLine, ';'), "\t" => substr_count($firstLine, "\t")];
        arsort($counts);
        $delimiter = $counts[array_key_first($counts)] > 0 ? (string) array_key_first($counts) : ',';
        $head = fgetcsv($fh, null, $delimiter, '"', '');
        if ($head === false || $head === [null]) {
            throw new AppException(ErrorCode::VALIDATION_ERROR, 'The file has no header row.', ['field' => 'file']);
        }
        $headers = array_filter(array_map(fn ($h) => mb_substr(trim(preg_replace('/\s+/u', ' ', (string) $h) ?? ''), 0, 64), $head), fn ($h) => $h !== '');
        yield array_values($headers);

        $line = 1;
        $count = 0;
        while (($cells = fgetcsv($fh, null, $delimiter, '"', '')) !== false) {
            $line++;
            if (trim(implode('', $cells)) === '') {
                continue;
            }
            if (++$count > $maxRows) {
                throw new AppException(ErrorCode::VALIDATION_ERROR, 'The file has more than '.number_format($maxRows).' rows. Split it into smaller files.', ['field' => 'file']);
            }
            $assoc = [];
            foreach ($headers as $i => $h) {
                $assoc[$h] = (string) ($cells[$i] ?? '');
            }
            yield ['line' => $line, 'cells' => $assoc];
        }
    }

    /**
     * Matches file headers to the import columns by name (case, spaces, _ and - ignored).
     *
     * @param  list<string>  $headers
     * @return array<string, string> column key → header in the file
     */
    public function mapColumns(array $headers): array
    {
        $norm = fn (string $h) => preg_replace('/[\s_\-.\/()#]+/u', '', mb_strtolower($h)) ?? '';
        $byNorm = [];
        foreach ($headers as $h) {
            $byNorm[$norm($h)] ??= $h;
        }
        $out = [];
        foreach (self::COLUMNS as $key => $aliases) {
            foreach ($aliases as $alias) {
                if (isset($byNorm[$alias]) && ! in_array($byNorm[$alias], $out, true)) {
                    $out[$key] = $byNorm[$alias];
                    break;
                }
            }
        }
        $missing = array_values(array_diff_key(self::REQUIRED, $out));
        if ($missing) {
            throw new AppException(ErrorCode::VALIDATION_ERROR, 'The file is missing the column'.(count($missing) > 1 ? 's ' : ' ').implode(', ', $missing).'. Download the template to see the expected columns.', ['field' => 'file']);
        }

        return $out;
    }

    /** Status cell → message status; empty means DELIVERED. */
    public static function parseStatus(string $v): ?string
    {
        $k = preg_replace('/[^a-z]/', '', strtolower($v)) ?? '';
        if ($k === '') {
            return 'DELIVERED';
        }
        foreach (self::STATUS_ALIASES as $status => $aliases) {
            if (in_array($k, $aliases, true)) {
                return $status;
            }
        }

        return null;
    }

    public static function parseSmsType(string $v): ?string
    {
        $k = strtolower(trim($v));

        return match (true) {
            $k === '' || str_starts_with($k, 'trans') || $k === 'otp' || $k === 'non-promotional' => 'TRANSACTIONAL',
            str_starts_with($k, 'promo') || $k === 'marketing' => 'PROMOTIONAL',
            default => null,
        };
    }

    /** SMS type named by a TAG cell, or null when the tag is something else. */
    private static function parseTagType(string $v): ?string
    {
        return match (strtolower($v)) {
            'transactional', 'transaction', 'trans', 'otp', 'non-promotional' => 'TRANSACTIONAL',
            'promotional', 'promotion', 'promo', 'marketing' => 'PROMOTIONAL',
            default => null,
        };
    }

    /**
     * Date/time cell → UTC instant. Times without an offset are Asia/Dhaka. Accepts ISO-8601,
     * YYYY-MM-DD [HH:MM[:SS]], DD/MM/YYYY (also - and .) with 24-hour or AM/PM time, "20 Nov 2026 10:15",
     * and Excel serial numbers.
     */
    public static function parseTime(string $v): ?CarbonImmutable
    {
        $v = trim(preg_replace('/\s+/u', ' ', $v) ?? '');
        if ($v === '') {
            return null;
        }
        if (preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/', $v)) {
            try {
                return CarbonImmutable::parse($v)->utc();
            } catch (Throwable) {
                return null;
            }
        }
        if (is_numeric($v) && (float) $v > 20000 && (float) $v < 80000) {
            return CarbonImmutable::create(1899, 12, 30, 0, 0, 0, Dhaka::TZ)->addSeconds((int) round((float) $v * 86400))->utc();
        }
        $v = preg_replace('/^(\d{4}-\d{2}-\d{2})T/', '$1 ', $v) ?? $v;
        $v = preg_replace('/\.\d+$/', '', $v) ?? $v; // fractional seconds
        $tz = new DateTimeZone(Dhaka::TZ);
        foreach (self::DATE_FORMATS as $format) {
            $d = DateTimeImmutable::createFromFormat('!'.$format, $v, $tz);
            $errors = DateTimeImmutable::getLastErrors();
            if ($d !== false && ($errors === false || ($errors['warning_count'] === 0 && $errors['error_count'] === 0))) {
                return CarbonImmutable::instance($d)->utc();
            }
        }

        return null;
    }
}
