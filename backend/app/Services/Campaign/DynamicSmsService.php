<?php

namespace App\Services\Campaign;

use App\Auth\TenantContext;
use App\Exceptions\AppException;
use App\Models\BlocklistEntry;
use App\Models\Campaign;
use App\Models\CampaignUpload;
use App\Models\Contact;
use App\Models\Organization;
use App\Models\SenderId;
use App\Services\Messaging\ComplianceService;
use App\Services\Messaging\RiskEvaluator;
use App\Services\Messaging\SendService;
use App\Services\Platform\AuditLogger;
use App\Services\Platform\NotificationService;
use App\Services\Platform\SettingsService;
use App\Services\Sms\MessageSegmentCalculator;
use App\Services\Sms\SmsCostCalculator;
use App\Services\Sms\SmsProviderManager;
use App\Services\Wallet\WalletService;
use App\Support\Dhaka;
use App\Support\ErrorCode;
use App\Support\Money;
use App\Support\Phone;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * Dynamic SMS: one personalised message per CSV row (docs/20, docs/21).
 *
 *  1. upload()   stores the CSV privately (orgs/<org>/dynamic-sms/<uuid>.csv), detects the
 *                header row and returns a preview. Upload ids are tenant-scoped: another
 *                organization's id is "not found".
 *  2. mapping    the customer picks the recipient column (required) and optionally a sender ID
 *                column. Both are removed from the personalisation fields.
 *  3. template   {{Column Name}} placeholders; only the remaining columns are valid. Unknown
 *                placeholders are rejected, never rendered as empty text.
 *  4. rows       each row is rendered on its own (no shared state between rows). A row whose phone
 *                is invalid, whose sender is not approved for this organization, or that lacks a
 *                value for a used placeholder is skipped and counted — never sent with a guess.
 *                missingValues = "reject" blocks the whole submission instead.
 *  5. submit     validates everything again, checks balance and risk, creates the campaign
 *                (kind DYNAMIC) and marks the upload used (once: a second submit of the same
 *                upload is a conflict).
 *  6. launch     CampaignRunner calls materialize() to re-read the file at launch time (sender
 *                approvals and opt-outs may have changed), then charges once and queues messages.
 *                The rendered text is stored in messages.body, the row's values in
 *                campaign_recipients.variables and the template in campaigns.message.
 *
 * Files hold up to 200,000 rows, so they are always read as a stream (DynamicCsvFile) and handled a
 * chunk at a time; no step may collect all rows.
 */
class DynamicSmsService
{
    public const PREVIEW_ROWS = 20;

    private const UPLOAD_TTL_HOURS = 24;

    /** Rows evaluated together and handed to the caller at once. */
    private const CHUNK = 1000;

    private const MAX_VALUE_CHARS = 500;

    private const PLACEHOLDER = '/\{\{\s*([^{}]{1,64}?)\s*\}\}/u';

    public function __construct(
        private readonly SettingsService $settings,
        private readonly ComplianceService $compliance,
        private readonly SendService $send,
        private readonly SmsCostCalculator $pricing,
        private readonly WalletService $wallet,
        private readonly RiskEvaluator $risk,
        private readonly AuditLogger $audit,
        private readonly CampaignService $campaigns,
    ) {}

    private function disk(): Filesystem
    {
        return Storage::disk((string) config('smsflow.uploads.disk', 'local'));
    }

    // ─── Upload ───

    /** @return array<string, mixed> */
    public function upload(TenantContext $ctx, UploadedFile $file): array
    {
        $ctx->requirePermission(['campaigns:write', 'sms:send']);
        $ctx->assertActive();
        $name = mb_substr(preg_replace('/[^\w.\- ]+/u', '_', $file->getClientOriginalName()) ?? 'upload.csv', 0, 120);
        $ext = strtolower($file->getClientOriginalExtension());
        if (! in_array($ext, ['csv', 'txt'], true)) {
            throw new AppException(ErrorCode::VALIDATION_ERROR, 'Upload a .csv file (Excel: File → Save As → CSV UTF-8).', ['field' => 'file']);
        }
        $size = (int) $file->getSize();
        if ($size === 0) {
            throw new AppException(ErrorCode::VALIDATION_ERROR, 'The file is empty.', ['field' => 'file']);
        }
        $maxBytes = (int) config('smsflow.uploads.dynamic_csv_max_bytes');
        if ($size > $maxBytes) {
            throw new AppException(ErrorCode::VALIDATION_ERROR, 'CSV files must be at most '.(int) ($maxBytes / 1048576).' MB.', ['field' => 'file']);
        }
        $id = (string) Str::uuid();
        $key = "orgs/{$ctx->organizationId}/dynamic-sms/{$id}.csv";
        $fh = fopen($file->getRealPath(), 'rb');
        try {
            DynamicCsvFile::assertUtf8Text($fh);
            $parsed = $this->scan($fh, $this->settings->campaignProcessing()['maxDynamicRows']);
            rewind($fh);
            $this->disk()->put($key, $fh);
        } finally {
            if (is_resource($fh)) {
                fclose($fh);
            }
        }
        $upload = new CampaignUpload;
        $upload->forceFill([
            'id' => $id, 'organizationId' => $ctx->organizationId, 'createdById' => $ctx->userId, 'fileKey' => $key, 'fileName' => $name,
            'sizeBytes' => $size, 'headers' => $parsed['headers'], 'rowCount' => $parsed['rowCount'], 'status' => 'READY',
            'expiresAt' => now()->addHours(self::UPLOAD_TTL_HOURS),
        ])->save();
        $this->audit->log('dynamic_sms.upload', $ctx->actor(), $ctx->organizationId, 'campaign_upload', $id, ['rows' => $parsed['rowCount'], 'bytes' => $size]);

        return $this->describe($upload, $parsed);
    }

    public function owned(TenantContext $ctx, string $id): CampaignUpload
    {
        $ctx->requirePermission('campaigns:read');

        return CampaignUpload::query()->where('organizationId', $ctx->organizationId)->whereKey($id)->first()
            ?? throw new AppException(ErrorCode::NOT_FOUND, 'Upload not found. Upload the file again.');
    }

    /** @return array<string, mixed> */
    public function show(TenantContext $ctx, string $id): array
    {
        $u = $this->owned($ctx, $id);

        $fh = $this->open($u);
        try {
            return $this->describe($u, $this->scan($fh));
        } finally {
            fclose($fh);
        }
    }

    /** @return array<string, mixed> */
    private function describe(CampaignUpload $u, array $parsed): array
    {
        return [
            'id' => $u->id,
            'fileName' => $u->fileName,
            'sizeBytes' => $u->sizeBytes,
            'headers' => $parsed['headers'],
            'rowCount' => $parsed['rowCount'],
            'emptyRows' => $parsed['emptyRows'],
            'malformedRows' => $parsed['malformedRows'],
            'preview' => $parsed['rows'],
            'suggestedRecipientColumn' => $this->guessPhoneColumn($parsed),
            'suggestedSenderColumn' => $this->firstHeaderMatching($parsed['headers'], '/^(sender|sender[ _-]?id|mask|masking)$/i'),
            'status' => $u->status,
            'expiresAt' => Dhaka::iso($u->expiresAt),
        ];
    }

    /** @return resource seekable stream; the caller closes it */
    private function open(CampaignUpload $u)
    {
        if (str_contains($u->fileKey, '..') || ! $this->disk()->exists($u->fileKey) || ! ($fh = $this->disk()->readStream($u->fileKey))) {
            throw new AppException(ErrorCode::CONFLICT, 'The uploaded file is no longer available. Upload it again.');
        }
        if (! stream_get_meta_data($fh)['seekable']) { // remote disks
            $tmp = tmpfile();
            stream_copy_to_stream($fh, $tmp);
            fclose($fh);
            rewind($tmp);

            return $tmp;
        }

        return $fh;
    }

    /**
     * Reads the whole file once: counts, plus the first rows for the preview.
     *
     * @param  resource  $fh
     * @return array{headers: list<string>, rows: list<array{line: int, cells: array<string, string>, malformed: bool}>, rowCount: int, emptyRows: int, malformedRows: int}
     */
    private function scan($fh, int $maxRows = PHP_INT_MAX): array
    {
        $csv = new DynamicCsvFile($fh);
        $first = [];
        foreach ($csv->rows($maxRows) as $row) {
            if (count($first) < self::PREVIEW_ROWS) {
                $first[] = $row;
            }
        }
        if ($csv->rowCount === 0) {
            throw new AppException(ErrorCode::VALIDATION_ERROR, 'The file has a header row but no data rows.', ['field' => 'file']);
        }

        return ['headers' => $csv->headers, 'rows' => $first, 'rowCount' => $csv->rowCount, 'emptyRows' => $csv->emptyRows, 'malformedRows' => $csv->malformedRows];
    }

    /** CSV values are untrusted: control characters (incl. line breaks) become spaces; length capped. */
    public static function cleanValue(string $v): string
    {
        $v = preg_replace('/[\x00-\x1F\x7F]+/u', ' ', $v) ?? '';

        return mb_substr(trim($v), 0, self::MAX_VALUE_CHARS);
    }

    private function guessPhoneColumn(array $parsed): ?string
    {
        $byName = $this->firstHeaderMatching($parsed['headers'], '/(phone|mobile|msisdn|number|contact|cell|মোবাইল|ফোন|নম্বর)/iu');
        if ($byName) {
            return $byName;
        }
        $sample = $parsed['rows'];
        foreach ($parsed['headers'] as $h) {
            $valid = count(array_filter($sample, fn ($r) => Phone::normalize($r['cells'][$h] ?? '') !== null));
            if ($sample && $valid >= max(1, (int) ceil(count($sample) * 0.6))) {
                return $h;
            }
        }

        return null;
    }

    private function firstHeaderMatching(array $headers, string $re): ?string
    {
        foreach ($headers as $h) {
            if (preg_match($re, $h)) {
                return $h;
            }
        }

        return null;
    }

    // ─── Mapping, template and rendering ───

    /**
     * @param  array{recipientColumn?: ?string, senderColumn?: ?string}  $mapping
     * @return array{recipientColumn: string, senderColumn: ?string, fields: list<string>}
     */
    public function resolveMapping(array $headers, array $mapping): array
    {
        $recipient = (string) ($mapping['recipientColumn'] ?? '');
        if ($recipient === '' || ! in_array($recipient, $headers, true)) {
            throw new AppException(ErrorCode::VALIDATION_ERROR, 'Choose the column that holds the recipient mobile numbers.', ['field' => 'recipientColumn']);
        }
        $sender = ($mapping['senderColumn'] ?? '') !== '' ? (string) $mapping['senderColumn'] : null;
        if ($sender !== null && (! in_array($sender, $headers, true) || $sender === $recipient)) {
            throw new AppException(ErrorCode::VALIDATION_ERROR, 'Choose a different column for the sender ID.', ['field' => 'senderColumn']);
        }

        return [
            'recipientColumn' => $recipient,
            'senderColumn' => $sender,
            // The recipient and sender columns are never personalisation fields.
            'fields' => array_values(array_filter($headers, fn ($h) => $h !== $recipient && $h !== $sender)),
        ];
    }

    /**
     * Placeholders of the template, resolved to field names (case-insensitive). Unknown names are
     * rejected — including the recipient and sender columns.
     *
     * @param  list<string>  $fields
     * @return list<string> canonical field names used
     */
    public function templateFields(string $template, array $fields, array $excluded = []): array
    {
        $byLower = [];
        foreach ($fields as $f) {
            $byLower[mb_strtolower($f)] = $f;
        }
        preg_match_all(self::PLACEHOLDER, $template, $m);
        $used = [];
        $unknown = [];
        foreach ($m[1] as $name) {
            $k = mb_strtolower(trim($name));
            if (isset($byLower[$k])) {
                $used[$byLower[$k]] = true;
            } else {
                $unknown[] = trim($name);
            }
        }
        if ($unknown) {
            $excludedHit = array_values(array_intersect(array_map('mb_strtolower', $unknown), array_map('mb_strtolower', array_filter($excluded))));
            throw new AppException(ErrorCode::VALIDATION_ERROR, $excludedHit
                ? 'The recipient number and sender ID columns cannot be used inside the message.'
                : 'Unknown field '.implode(', ', array_map(fn ($u) => '{{'.$u.'}}', array_unique($unknown))).'. Use one of the listed columns.', ['field' => 'message', 'unknown' => array_values(array_unique($unknown))]);
        }
        if (preg_match('/\{\{|\}\}/', preg_replace(self::PLACEHOLDER, '', $template) ?? '')) {
            throw new AppException(ErrorCode::VALIDATION_ERROR, 'The message has an unfinished {{field}} placeholder.', ['field' => 'message']);
        }

        return array_keys($used);
    }

    /**
     * Renders one row. Values come only from that row. Returns the text and the fields that had
     * no value (the caller skips or rejects such rows; nothing is substituted).
     *
     * @param  array<string, string>  $cells
     * @param  list<string>  $fields
     * @return array{body: string, missing: list<string>}
     */
    public function render(string $template, array $cells, array $fields): array
    {
        $byLower = [];
        foreach ($fields as $f) {
            $byLower[mb_strtolower($f)] = $f;
        }
        $missing = [];
        $body = preg_replace_callback(self::PLACEHOLDER, function ($m) use ($byLower, $cells, &$missing) {
            $field = $byLower[mb_strtolower(trim($m[1]))] ?? null;
            $value = $field !== null ? ($cells[$field] ?? '') : '';
            if ($value === '') {
                $missing[] = $field ?? trim($m[1]);
            }

            return $value;
        }, $template) ?? $template;

        return ['body' => $body, 'missing' => array_values(array_unique($missing))];
    }

    /**
     * Evaluates every row of an upload for a mapping + template. Row-by-row, no shared state. The
     * evaluated rows are passed to $each in file order, a chunk at a time, and then forgotten.
     *
     * @param  (callable(list<array<string, mixed>>): void)|null  $each
     * @return array{stats: array<string, mixed>, mapping: array<string, mixed>, usedFields: list<string>, defaultSender: array<string, mixed>}
     */
    public function evaluate(string $organizationId, CampaignUpload $upload, array $input, ?callable $each = null): array
    {
        $fh = $this->open($upload);
        try {
            return $this->evaluateFile($organizationId, new DynamicCsvFile($fh), $input, $each);
        } finally {
            fclose($fh);
        }
    }

    private function evaluateFile(string $organizationId, DynamicCsvFile $csv, array $input, ?callable $each): array
    {
        $map = $this->resolveMapping($csv->headers, $input);
        $template = (string) ($input['message'] ?? '');
        if (trim($template) === '') {
            throw new AppException(ErrorCode::VALIDATION_ERROR, 'Write a message.', ['field' => 'message']);
        }
        $used = $this->templateFields($template, $map['fields'], [$map['recipientColumn'], $map['senderColumn']]);
        $smsType = (string) ($input['smsType'] ?? 'TRANSACTIONAL');
        $policy = $this->settings->smsPolicy();
        $optOut = $smsType === 'PROMOTIONAL' && $policy['appendOptOutText'] ? "\n".$policy['promotionalOptOutText'] : '';

        // Sender: per-row column (validated against this organization's APPROVED sender IDs) or the composer's choice.
        $defaultSender = $this->send->resolveSender($organizationId, ($input['senderId'] ?? '') ?: null);
        $approved = [];
        if ($map['senderColumn'] !== null) {
            foreach (SenderId::query()->where('organizationId', $organizationId)->where('status', 'APPROVED')->get(['id', 'value', 'type']) as $s) {
                $approved[mb_strtolower($s->value)] = ['id' => $s->id, 'value' => $s->value, 'type' => $s->type->value];
            }
        }
        $plan = $this->pricing->planFor($organizationId);
        $rates = ['MASKING' => SmsCostCalculator::rateFor($plan, $smsType, 'MASKING'), 'NON_MASKING' => SmsCostCalculator::rateFor($plan, $smsType, 'NON_MASKING')];
        $blocked = $this->contentBlocklist();

        $seen = []; // number => line of its first row; the only thing kept for the whole file
        $stats = ['totalRows' => 0, 'valid' => 0, 'invalidPhone' => 0, 'duplicates' => 0, 'missingValues' => 0, 'invalidSender' => 0,
            'malformed' => 0, 'tooLong' => 0, 'blockedContent' => 0, 'segments' => 0, 'maxSegments' => 0, 'estimatedCost' => '0', 'unicodeRows' => 0, 'blocked' => 0, 'suppressed' => 0];
        $chunk = [];
        $flush = function () use (&$chunk, &$stats, $organizationId, $smsType, $each) {
            $this->finishChunk($organizationId, $smsType, $chunk, $stats);
            if ($each) {
                $each($chunk);
            }
            $chunk = [];
        };
        $columns = array_values(array_filter([$map['recipientColumn'], $map['senderColumn'], ...$used], fn ($v) => $v !== null));
        foreach ($csv->rows(columns: $columns) as $r) {
            $cells = $r['cells'];
            $row = ['line' => $r['line'], 'raw' => $cells[$map['recipientColumn']], 'phone' => null, 'status' => 'INCLUDED', 'reason' => null, 'body' => null, 'sender' => null, 'segments' => 0, 'encoding' => null, 'cost' => '0', 'variables' => []];
            $row['phone'] = $phone = Phone::normalize($row['raw']);
            $key = $phone === null ? 0 : (int) ltrim($phone, '+');
            if ($r['malformed']) {
                [$row['status'], $row['reason']] = ['SKIPPED_INVALID', 'Row has more cells than the header'];
                $stats['malformed']++;
            } elseif ($phone === null) {
                [$row['status'], $row['reason']] = ['SKIPPED_INVALID', 'Invalid Bangladeshi mobile number'];
                $stats['invalidPhone']++;
            } elseif (isset($seen[$key])) {
                [$row['status'], $row['reason']] = ['SKIPPED_DUPLICATE', "Duplicate of row {$seen[$key]}"];
                $stats['duplicates']++;
            }
            if ($row['status'] === 'INCLUDED') {
                $seen[$key] = $r['line'];
                if ($map['senderColumn'] !== null) {
                    $sv = trim($cells[$map['senderColumn']] ?? '');
                    $row['sender'] = $sv === '' ? $defaultSender : ($approved[mb_strtolower($sv)] ?? null);
                    if ($row['sender'] === null) {
                        [$row['status'], $row['reason']] = ['SKIPPED_INVALID', 'Sender ID "'.mb_substr($sv, 0, 20).'" is not approved for this account'];
                        $stats['invalidSender']++;
                    }
                } else {
                    $row['sender'] = $defaultSender;
                }
            }
            if ($row['status'] === 'INCLUDED') {
                $rendered = $this->render($template, $cells, $used);
                if ($rendered['missing']) {
                    [$row['status'], $row['reason']] = ['SKIPPED_INVALID', 'No value for '.implode(', ', $rendered['missing'])];
                    $stats['missingValues']++;
                } else {
                    $body = $rendered['body'].$optOut;
                    $seg = MessageSegmentCalculator::calculate($body, $policy['segmentation']);
                    $hit = $this->blockedHit($blocked, $body);
                    if ($seg['exceedsMax']) {
                        [$row['status'], $row['reason']] = ['SKIPPED_INVALID', "Message needs {$seg['segments']} segments (max {$policy['segmentation']['maxSegments']})"];
                        $stats['tooLong']++;
                    } elseif ($hit) {
                        [$row['status'], $row['reason']] = ['SKIPPED_BLOCKED', $hit];
                        $stats['blockedContent']++;
                    } else {
                        $row['body'] = $body;
                        $row['segments'] = $seg['segments'];
                        $row['encoding'] = $seg['encoding'];
                        $row['rate'] = $rates[$row['sender']['type']];
                        $row['cost'] = SmsCostCalculator::messageCost($seg['segments'], 1, $row['rate']);
                        $row['variables'] = array_intersect_key($cells, array_flip($used));
                    }
                }
            }
            $chunk[] = $row;
            if (count($chunk) >= self::CHUNK) {
                $flush();
            }
        }
        if ($chunk) {
            $flush();
        }
        $stats['totalRows'] = $csv->rowCount;
        $stats['invalid'] = $stats['totalRows'] - $stats['valid'] - $stats['duplicates'];
        $stats['estimatedCost'] = Money::round($stats['estimatedCost'], 2);

        return ['stats' => $stats, 'mapping' => $map, 'usedFields' => $used, 'defaultSender' => $defaultSender];
    }

    /** Platform blocklist and (promotional) opt-outs, like regular campaigns; then counts the rows that will be sent. */
    private function finishChunk(string $organizationId, string $smsType, array &$rows, array &$stats): void
    {
        $included = [];
        foreach ($rows as $row) {
            if ($row['status'] === 'INCLUDED') {
                $included[] = $row['phone'];
            }
        }
        $promotional = $smsType === 'PROMOTIONAL' && $included;
        $blocked = $this->compliance->blockedNumbers($included);
        $suppressed = $promotional ? $this->compliance->suppressedNumbers($organizationId, $included) : [];
        $optedOut = $promotional ? Contact::query()->where('organizationId', $organizationId)->whereIn('phone', $included)->where('consentStatus', 'OPTED_OUT')->pluck('phone')->flip()->all() : [];
        foreach ($rows as &$row) {
            if ($row['status'] !== 'INCLUDED') {
                continue;
            }
            if (isset($blocked[$row['phone']])) {
                [$row['status'], $row['reason']] = ['SKIPPED_BLOCKED', 'Number is blocked on the platform'];
                $stats['blocked']++;
            } elseif (isset($suppressed[$row['phone']]) || isset($optedOut[$row['phone']])) {
                [$row['status'], $row['reason']] = ['SKIPPED_SUPPRESSED', 'Recipient opted out of promotional messages'];
                $stats['suppressed']++;
            } else {
                $stats['valid']++;
                $stats['segments'] += $row['segments'];
                $stats['maxSegments'] = max($stats['maxSegments'], $row['segments']);
                $stats['unicodeRows'] += (int) ($row['encoding'] === 'UCS2');
                $stats['estimatedCost'] = Money::add($stats['estimatedCost'], $row['cost']);
            }
        }
        unset($row);
    }

    /** @return list<array{type: string, value: string}> */
    private function contentBlocklist(): array
    {
        return BlocklistEntry::query()->whereIn('type', ['KEYWORD', 'URL_DOMAIN'])->get(['type', 'value'])
            ->map(fn ($e) => ['type' => $e->type->value, 'value' => mb_strtolower((string) $e->value)])->filter(fn ($e) => $e['value'] !== '')->values()->all();
    }

    private function blockedHit(array $entries, string $body): ?string
    {
        $lower = mb_strtolower($body);
        foreach ($entries as $e) {
            if (str_contains($lower, $e['value'])) {
                return $e['type'] === 'URL_DOMAIN' ? 'Message contains a link to a blocked domain' : 'Message contains blocked content';
            }
        }

        return null;
    }

    // ─── Preview, estimate, submit ───

    /** @return array<string, mixed> row-by-row preview (paged) + statistics */
    public function preview(TenantContext $ctx, array $input): array
    {
        $ctx->requirePermission(['campaigns:write', 'sms:send']);
        $upload = $this->owned($ctx, (string) ($input['uploadId'] ?? ''));
        $offset = max(0, (int) ($input['offset'] ?? 0));
        $limit = min(50, max(1, (int) ($input['limit'] ?? 20)));
        $page = [];
        $at = 0;
        $e = $this->evaluate($ctx->organizationId, $upload, $input, function (array $rows) use (&$page, &$at, $offset, $limit) {
            $from = max(0, $offset - $at);
            if ($from < count($rows) && count($page) < $limit) {
                array_push($page, ...array_slice($rows, $from, $limit - count($page)));
            }
            $at += count($rows);
        });

        return [
            'stats' => $e['stats'],
            'fields' => $e['mapping']['fields'],
            'usedFields' => $e['usedFields'],
            'rows' => array_map(fn ($r) => [
                'line' => $r['line'], 'recipient' => $r['phone'] ?? $r['raw'], 'status' => $r['status'], 'reason' => $r['reason'],
                'message' => $r['body'], 'sender' => $r['sender']['value'] ?? null, 'segments' => $r['segments'], 'encoding' => $r['encoding'], 'cost' => Money::round($r['cost'], 4),
            ], $page),
            'offset' => $offset,
            'total' => $e['stats']['totalRows'],
        ];
    }

    /** @return array<string, mixed> */
    private function validateForSubmit(TenantContext $ctx, CampaignUpload $upload, array $input): array
    {
        $policy = $this->settings->smsPolicy();
        $sample = []; // the first messages that would be sent, for the content check and the summary
        $e = $this->evaluate($ctx->organizationId, $upload, $input, function (array $rows) use (&$sample) {
            foreach ($rows as $r) {
                if (count($sample) >= 50) {
                    return;
                }
                if ($r['status'] === 'INCLUDED') {
                    $sample[] = ['phone' => $r['phone'], 'body' => $r['body']];
                }
            }
        });
        $this->compliance->assertContentAllowed((string) $input['message']);
        if (($input['missingValues'] ?? 'skip') === 'reject' && $e['stats']['missingValues'] > 0) {
            throw new AppException(ErrorCode::VALIDATION_ERROR, "{$e['stats']['missingValues']} rows have no value for a field used in the message. Fill them in or choose to skip such rows.", ['field' => 'missingValues']);
        }
        if ($e['stats']['valid'] === 0) {
            throw new AppException(ErrorCode::VALIDATION_ERROR, 'None of the rows can be sent (invalid numbers, missing values, unapproved sender IDs, blocked or opted out).', ['field' => 'file']);
        }
        $scheduledAt = null;
        if (($input['scheduleMode'] ?? 'now') === 'later') {
            $scheduledAt = CampaignService::parseScheduledAt($input['scheduledAt'] ?? null);
            if (! $scheduledAt || $scheduledAt->lt(CarbonImmutable::now()->addMinute()) || $scheduledAt->gt(CarbonImmutable::now()->addDays(90))) {
                throw new AppException(ErrorCode::VALIDATION_ERROR, 'Choose a time between one minute and 90 days from now.', ['field' => 'scheduledAt']);
            }
        }
        $smsType = (string) $input['smsType'];
        if ($smsType === 'PROMOTIONAL') {
            $this->compliance->assertNotQuietHours($policy, $scheduledAt ?? CarbonImmutable::now());
        }
        $org = Organization::query()->findOrFail($ctx->organizationId, ['id', 'requireCampaignReview', 'createdAt']);
        $risk = $this->risk->evaluate((string) $input['message']."\n".implode("\n", array_column($sample, 'body')), $smsType, $e['stats']['valid'], $org->createdAt->diffInSeconds(now()) / 86400);
        $reasons = $risk['reasons'];
        if ($org->requireCampaignReview && ($smsType === 'PROMOTIONAL' || $e['stats']['valid'] > 50)) {
            $reasons[] = "Your account's campaigns get a safety check before sending";
        }
        $balance = $this->wallet->balance($ctx->organizationId);

        return $e + ['sample' => $sample[0] ?? null, 'scheduledAt' => $scheduledAt, 'reviewReasons' => $reasons, 'balance' => $balance, 'batchSize' => $this->campaigns->resolveBatchSize($input['batchSize'] ?? null)];
    }

    /** @return array<string, mixed> final confirmation summary */
    public function estimate(TenantContext $ctx, array $input): array
    {
        $ctx->requirePermission(['campaigns:write', 'sms:send']);
        $upload = $this->owned($ctx, (string) ($input['uploadId'] ?? ''));
        $v = $this->validateForSubmit($ctx, $upload, $input);
        $s = $v['stats'];
        $first = $v['sample'];

        return [
            'name' => $this->name($input),
            'messageType' => $input['smsType'],
            'recipients' => $s['valid'],
            'stats' => $s,
            'senderValue' => $v['defaultSender']['value'],
            'senderColumn' => $v['mapping']['senderColumn'],
            'recipientColumn' => $v['mapping']['recipientColumn'],
            'variables' => $v['usedFields'],
            'segments' => $s['segments'],
            'segmentsPerMessageMax' => $s['maxSegments'],
            'estimatedCost' => $s['estimatedCost'],
            'balance' => Money::round($v['balance'], 2),
            'sufficientBalance' => Money::cmp($v['balance'], $s['estimatedCost']) >= 0,
            'requiresReview' => (bool) $v['reviewReasons'],
            'reviewReasons' => $v['reviewReasons'],
            'scheduledAt' => Dhaka::iso($v['scheduledAt']),
            'batchSize' => $v['batchSize'],
            'batches' => (int) ceil($s['valid'] / max(1, $v['batchSize'])),
            'sample' => $first ? ['recipient' => $first['phone'], 'message' => $first['body']] : null,
        ];
    }

    private function name(array $input): string
    {
        $n = trim((string) ($input['name'] ?? ''));

        return $n !== '' ? mb_substr($n, 0, 120) : 'Dynamic SMS '.Dhaka::formatDateTime(CarbonImmutable::now());
    }

    /** @return array{campaign: Campaign, launchNow: bool} */
    public function submit(TenantContext $ctx, array $input): array
    {
        $ctx->requirePermission(['campaigns:write', 'sms:send']);
        $ctx->assertActive();
        if (empty($input['confirmed'])) {
            throw new AppException(ErrorCode::VALIDATION_ERROR, 'Confirm the summary before sending.', ['field' => 'confirmed']);
        }
        app(SmsProviderManager::class)->sendingProvider();
        $upload = $this->owned($ctx, (string) ($input['uploadId'] ?? ''));
        if ($upload->status !== 'READY') {
            throw new AppException(ErrorCode::CONFLICT, 'This file was already used for a campaign. Upload it again to send another one.');
        }
        $v = $this->validateForSubmit($ctx, $upload, $input);
        if (Money::cmp($v['balance'], $v['stats']['estimatedCost']) < 0) {
            throw new AppException(ErrorCode::INSUFFICIENT_BALANCE, "This campaign needs BDT {$v['stats']['estimatedCost']}; your balance is BDT ".Money::round($v['balance'], 2).'. Add balance and try again.');
        }
        // The launch checks this again. Refusing here saves the customer a review and a failed launch.
        if (! $v['scheduledAt']) {
            $this->compliance->assertWithinSendingLimits($ctx->organizationId, $v['stats']['valid']);
        }
        $status = $v['reviewReasons'] ? 'PENDING_REVIEW' : 'SCHEDULED';
        $policy = $this->settings->smsPolicy();
        $seg = MessageSegmentCalculator::calculate((string) $input['message'], $policy['segmentation']);
        $campaign = DB::transaction(function () use ($ctx, $input, $upload, $v, $status, $seg) {
            // Exactly one campaign per upload, even for concurrent submits.
            if (! CampaignUpload::query()->whereKey($upload->id)->where('organizationId', $ctx->organizationId)->where('status', 'READY')->update(['status' => 'USED', 'updatedAt' => now()->format('Y-m-d H:i:s.v')])) {
                throw new AppException(ErrorCode::CONFLICT, 'This file was already used for a campaign.');
            }
            $c = Campaign::query()->forceCreate([
                'organizationId' => $ctx->organizationId, 'createdById' => $ctx->userId, 'kind' => 'DYNAMIC',
                'name' => $this->name($input), 'smsType' => $input['smsType'],
                'senderIdId' => $v['defaultSender']['id'], 'senderValue' => $v['defaultSender']['value'], 'senderType' => $v['defaultSender']['type'],
                'message' => (string) $input['message'], 'encoding' => $seg['encoding'], 'segmentsPerMessage' => max(1, $v['stats']['maxSegments']),
                'audience' => ['groupIds' => [], 'numbers' => []], 'scheduledAt' => $v['scheduledAt'], 'status' => $status,
                'estimatedCost' => $v['stats']['estimatedCost'], 'recipientCount' => $v['stats']['valid'], 'batchSize' => $v['batchSize'],
                'reviewNote' => $v['reviewReasons'] ? implode('; ', $v['reviewReasons']) : null,
                'dynamicConfig' => [
                    'uploadId' => $upload->id, 'fileName' => $upload->fileName, 'rowCount' => $v['stats']['totalRows'],
                    'recipientColumn' => $v['mapping']['recipientColumn'], 'senderColumn' => $v['mapping']['senderColumn'],
                    'fields' => $v['usedFields'], 'missingValues' => ($input['missingValues'] ?? 'skip') === 'reject' ? 'reject' : 'skip',
                    'defaultSenderId' => (string) ($input['senderId'] ?? ''),
                ],
            ]);
            CampaignUpload::query()->whereKey($upload->id)->update(['campaignId' => $c->id]);

            return $c;
        });
        if ($status === 'PENDING_REVIEW') {
            app(NotificationService::class)->notifyStaff('staff.campaign_risk', "Campaign held for a safety check: {$campaign->name}", implode('; ', $v['reviewReasons']), '/admin/campaigns?status=PENDING_REVIEW');
        }
        $this->audit->log($status === 'PENDING_REVIEW' ? 'campaign.submit_for_review' : 'campaign.schedule', $ctx->actor(), $ctx->organizationId, 'campaign', $campaign->id, [
            'kind' => 'DYNAMIC', 'recipients' => $v['stats']['valid'], 'skipped' => $v['stats']['totalRows'] - $v['stats']['valid'],
            'estimatedCost' => $v['stats']['estimatedCost'], 'scheduledAt' => Dhaka::iso($v['scheduledAt']), 'reasons' => $v['reviewReasons'], 'batchSize' => $v['batchSize'],
        ]);

        return ['campaign' => $campaign, 'launchNow' => $status === 'SCHEDULED' && ! $v['scheduledAt']];
    }

    /**
     * Passes the rows of a DYNAMIC campaign at launch time to $each, a chunk at a time, in the shape
     * CampaignRunner expects. Re-evaluated from the stored file so sender approvals, opt-outs and the
     * blocklist are current. May throw after some chunks: call it inside the launch transaction.
     *
     * @param  callable(list<array{phone: string, contactId: null, variables: array<string, string>, status: string, body?: string, sender?: array, segments?: int, encoding?: string, rate?: string}>): void  $each
     */
    public function materialize(Campaign $campaign, callable $each): void
    {
        $cfg = (array) $campaign->dynamicConfig;
        $upload = CampaignUpload::query()->where('organizationId', $campaign->organizationId)->whereKey($cfg['uploadId'] ?? '')->first()
            ?? throw new AppException(ErrorCode::CONFLICT, 'The uploaded file of this campaign is no longer available.');
        $limit = $this->settings->campaignProcessing()['maxDynamicRows'];
        if ($upload->rowCount > $limit) {
            throw new AppException(ErrorCode::VALIDATION_ERROR, 'Campaigns are limited to '.number_format($limit).' recipients.');
        }
        $e = $this->evaluate($campaign->organizationId, $upload, [
            'recipientColumn' => $cfg['recipientColumn'] ?? '', 'senderColumn' => $cfg['senderColumn'] ?? null,
            'message' => $campaign->message, 'smsType' => $campaign->smsType->value, 'senderId' => $cfg['defaultSenderId'] ?? '',
        ], function (array $rows) use ($each) {
            $out = [];
            foreach ($rows as $r) {
                $phone = $r['phone'] ?? mb_substr((string) $r['raw'], 0, 32);
                if ($phone === '') {
                    $phone = 'row-'.$r['line'];
                }
                $base = ['phone' => $phone, 'contactId' => null, 'variables' => $r['variables'], 'status' => $r['status'], 'line' => $r['line']];
                $out[] = $r['status'] === 'INCLUDED'
                    ? $base + ['body' => $r['body'], 'sender' => $r['sender'], 'segments' => $r['segments'], 'encoding' => $r['encoding'], 'rate' => $r['rate']]
                    : $base;
            }
            $each($out);
        });
        if (($cfg['missingValues'] ?? 'skip') === 'reject' && $e['stats']['missingValues'] > 0) {
            throw new AppException(ErrorCode::VALIDATION_ERROR, 'Some rows have no value for a field used in the message.');
        }
    }

    /** Deletes the stored CSV once the rows live in campaign_recipients/messages, or the upload expired. */
    public function cleanup(): int
    {
        $n = 0;
        $stale = CampaignUpload::query()->where(function ($q) {
            $q->where(fn ($w) => $w->where('status', 'READY')->where('expiresAt', '<', now()->format('Y-m-d H:i:s.v')))
                // Kept while the campaign can still launch (incl. a FAILED launch the customer may retry, for 7 days).
                ->orWhere(fn ($w) => $w->where('status', 'USED')->whereExists(fn ($e) => $e->from('campaigns')->whereColumn('campaigns.id', 'campaign_uploads.campaignId')
                    ->where(fn ($s) => $s->whereIn('campaigns.status', ['COMPLETED', 'CANCELLED'])
                        // Started: the launch may still be reading the file until the first batch is out.
                        ->orWhere(fn ($f) => $f->whereIn('campaigns.status', ['PROCESSING', 'PAUSED'])->whereNotNull('campaigns.lastBatchAt'))
                        ->orWhere(fn ($f) => $f->where('campaigns.status', 'FAILED')->where('campaigns.updatedAt', '<', now()->subDays(7)->format('Y-m-d H:i:s.v'))))));
        })->limit(200)->get(['id', 'fileKey']);
        foreach ($stale as $u) {
            if (! str_contains($u->fileKey, '..')) {
                $this->disk()->delete($u->fileKey);
            }
            CampaignUpload::query()->whereKey($u->id)->update(['status' => 'EXPIRED', 'updatedAt' => now()->format('Y-m-d H:i:s.v')]);
            $n++;
        }

        return $n;
    }

    /** CSV template customers can download. */
    public static function templateCsv(): string
    {
        return "\u{FEFF}Retail Name,Mobile Number,Due Amount,Invoice\r\nRahim Store,01712345678,1500,INV-001\r\nKarim Traders,01812345678,2500,INV-002\r\nNoor Enterprise,01912345678,3000,INV-003\r\n";
    }
}
