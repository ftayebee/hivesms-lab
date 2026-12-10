<?php

namespace App\Services\Sms\Providers;

use App\Services\Sms\DeliveryStatus;
use App\Services\Sms\MessageSegmentCalculator;
use App\Services\Sms\SendSmsInput;
use App\Services\Sms\SendSmsResult;
use App\Services\Sms\WebhookRequest;
use App\Support\Phone;
use Illuminate\Http\Client\Pool;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * Automas Technologies (https://sms.automas.com.bd/api, read 2026-10-31; port of automas-provider.ts).
 *
 * Uses the plain HTTP endpoint with a form POST, so the API key stays out of URLs and access logs.
 * It is the only endpoint documenting the Unicode flags, and it needs one request per message so
 * each message gets its own id. Response shapes were recorded from the live API using a
 * deliberately invalid key: {"response":[{"status":106,"id":165804,"msisdn":"8801700000000"}]}.
 * A failed send still carries an id, so only status 0 means accepted.
 *
 * Delivery reports: the documented API has none, but the logged-in panel has Developer Options →
 * DLR Push Conf with a success URL and a fail URL and an undocumented payload. Both URLs point at
 * /api/v1/webhooks/sms/automas with ?token=<webhook secret> and ?result=delivered or ?result=failed,
 * so the outcome comes from which URL Automas calls; the message id is read from the usual field
 * names, and every report is kept (sms webhook events) so the real format can be confirmed.
 * hasDeliveryReports() stays false: messages are never polled or expired, they only move when a push
 * arrives. Inbound SMS is not offered.
 *
 * verified() stays false until the checklist in docs/05-integrations.md passes with a real key.
 */
class AutomasSmsProvider extends BaseSmsProvider
{
    private const SEND_URL = 'https://api.automas.com.bd/smsapiv3';

    private const BALANCE_URL = 'https://api.automas.com.bd/getbalancev3';

    private const UNICODE = '8';

    private const CONCURRENCY = 5;

    private const STATUS_MESSAGES = [
        101 => 'Invalid message length.',
        102 => 'Sender ID is not approved by the SMS provider.',
        103 => 'SMS provider authentication failed.',
        104 => 'SMS provider rejected the account as invalid.',
        105 => 'Invalid recipient number.',
        106 => 'Incorrect SMS provider API key.',
        107 => 'SMS provider account is suspended.',
        108 => "This server's IP address is not allowed by the SMS provider.",
        109 => 'API access is not enabled on the SMS provider account.',
        110 => 'Recipient is on the Do Not Disturb list.',
        111 => 'Message contains a word blocked by the SMS provider.',
        1000 => 'SMS provider balance is insufficient.',
        2000 => 'Destination provider is unavailable.',
        2300 => 'Destination route issue.',
        2400 => 'API access is not enabled on the SMS provider account.',
        3000 => 'Destination provider is unavailable.',
        3300 => 'SMS provider system error.',
        4000 => 'Destination provider is unavailable.',
    ];

    /**
     * Only faults of the message itself are final. Account problems (key, suspension, IP allowlist,
     * empty balance) are retried with backoff so that customers' messages survive until an operator
     * fixes the account; they are refunded if the retries run out.
     */
    private const PERMANENT_STATUSES = [101, 102, 105, 110, 111];

    /** Field names a DLR push may carry the message id (as returned by send) in, lower-cased. */
    private const ID_FIELDS = ['id', 'msgid', 'msg_id', 'messageid', 'message_id', 'smsid', 'sms_id', 'uid', 'refid', 'ref_id', 'reference', 'requestid', 'request_id'];

    private const STATUS_FIELDS = ['dlr_status', 'dlrstatus', 'dlr', 'status', 'stat', 'state', 'deliverystatus', 'delivery_status'];

    public function __construct(
        private readonly string $apiKey,
        private readonly int $timeoutSeconds = 15,
        private readonly string $webhookSecret = '',
    ) {}

    public function key(): string
    {
        return 'automas';
    }

    public function displayName(): string
    {
        return 'Automas Technologies';
    }

    public function verified(): bool
    {
        return false;
    }

    public function hasDeliveryReports(): bool
    {
        return false;
    }

    /** @return array<string, string> */
    private function form(SendSmsInput $input): array
    {
        $form = [
            'apikey' => $this->apiKey,
            'sender' => ltrim($input->senderId, '+'),
            'msisdn' => ltrim($input->to, '+'),
            'smstext' => $input->message,
        ];
        // Per the logged-in API page: type=long for multi-part, smsformat=8 for Unicode.
        if (MessageSegmentCalculator::calculate($input->message)['segments'] > 1) {
            $form['type'] = 'long';
        }
        if ($input->encoding === 'UCS2') {
            $form['smsformat'] = self::UNICODE;
        }

        return $form;
    }

    public function send(SendSmsInput $input): SendSmsResult
    {
        return $this->sendBulk([$input])[0];
    }

    public function sendBulk(array $inputs): array
    {
        if ($this->apiKey === '') {
            // An account problem like the ones above: customers' messages wait for an operator to fix it.
            return array_map(fn () => SendSmsResult::failed(true, 'PROVIDER_NOT_CONFIGURED', 'SMS provider API key is not configured.'), $inputs);
        }
        $results = [];
        foreach (array_chunk($inputs, self::CONCURRENCY) as $chunk) {
            $responses = Http::pool(fn (Pool $pool) => array_map(
                fn (SendSmsInput $i) => $pool->asForm()->acceptJson()->connectTimeout(min(5, $this->timeoutSeconds))->timeout($this->timeoutSeconds)->post(self::SEND_URL, $this->form($i)),
                $chunk,
            ));
            foreach ($chunk as $idx => $input) {
                $results[] = $this->toResult($responses[$idx] ?? null, $input);
            }
        }

        return $results;
    }

    private function toResult(mixed $res, SendSmsInput $input): SendSmsResult
    {
        if (! $res instanceof Response) {
            return HttpSmsProvider::classifyConnectionError($res instanceof \Throwable ? $res->getMessage() : '');
        }
        $status = $res->status();
        $text = $res->body();
        Log::info('provider send response', ['provider' => $this->key(), 'status' => $status, 'to' => Phone::mask($input->to)]);
        if ($status === 429 || $status === 503) {
            return SendSmsResult::failed(true, "HTTP_{$status}", 'Provider temporarily unavailable.', mb_substr($text, 0, 500));
        }
        if ($status >= 500) {
            return SendSmsResult::unconfirmed("HTTP_{$status}", 'The SMS provider returned an error after receiving the message.', mb_substr($text, 0, 500));
        }

        return $this->interpretSendResponse($status, $text, $input->reference);
    }

    private function interpretSendResponse(int $httpStatus, string $text, string $reference): SendSmsResult
    {
        $json = json_decode($text, true);
        $entry = is_array($json) && is_array($json['response'][0] ?? null) ? $json['response'][0] : null;
        $code = $entry['status'] ?? null;
        // The message may or may not have gone out, and without a client reference a resend could
        // deliver it twice. Undocumented statuses are the same: nothing says it was refused.
        if (! is_numeric($code)) {
            return SendSmsResult::unconfirmed("INVALID_RESPONSE_{$httpStatus}", 'Unexpected response from the SMS provider.', mb_substr($text, 0, 500));
        }
        $code = (int) $code;
        if ($code === 0) {
            return SendSmsResult::accepted((string) ($entry['id'] ?? $reference), $entry);
        }
        if (! isset(self::STATUS_MESSAGES[$code])) {
            return SendSmsResult::unconfirmed("AUTOMAS_{$code}", 'Unexpected status from the SMS provider.', $entry);
        }

        return SendSmsResult::failed(! in_array($code, self::PERMANENT_STATUSES, true), "AUTOMAS_{$code}", self::STATUS_MESSAGES[$code], $entry);
    }

    public function deliveryStatus(string $providerMessageId): DeliveryStatus
    {
        return new DeliveryStatus('UNKNOWN');
    }

    /** Answers {"response":"10000.0"}. The URL holds the key, so errors are logged without their message. */
    public function balance(): ?array
    {
        if ($this->apiKey === '') {
            return null;
        }
        try {
            $res = Http::acceptJson()->connectTimeout(3)->timeout(5)->get(self::BALANCE_URL, ['apikey' => $this->apiKey]);
        } catch (\Throwable $e) {
            Log::warning('provider balance request failed', ['provider' => $this->key(), 'error' => $e::class]);

            return null;
        }
        $amount = $res->successful() ? $res->json('response') : null;
        if (! is_numeric($amount)) {
            Log::warning('provider balance unreadable', ['provider' => $this->key(), 'status' => $res->status()]);

            return null;
        }

        return ['amount' => (float) $amount, 'currency' => 'BDT', 'unit' => 'BDT'];
    }

    /** Automas cannot sign its pushes, so the DLR URLs carry the webhook secret as ?token=. No secret, no reports. */
    public function verifyWebhook(WebhookRequest $request): bool
    {
        $token = $request->query['token'] ?? null;

        return $this->webhookSecret !== '' && is_string($token) && $token !== '' && hash_equals($this->webhookSecret, $token);
    }

    public function parseDeliveryWebhook(WebhookRequest $request): array
    {
        $result = strtolower((string) ($request->query['result'] ?? ''));
        $query = array_diff_key($request->query, ['token' => 1, 'result' => 1]);
        $body = $request->body();
        if ($body === [] && $request->rawBody !== '' && ! $request->isJson()) {
            $decoded = json_decode($request->rawBody, true); // JSON sent without a JSON content type
            $body = is_array($decoded) ? $decoded : [];
        }
        $items = array_is_list($body) && $body !== [] ? $body : (is_array($body['response'] ?? null) && array_is_list($body['response']) ? $body['response'] : [$query + $body]);

        $out = [];
        foreach ($items as $item) {
            if (! is_array($item)) {
                continue;
            }
            $fields = array_change_key_case($item, CASE_LOWER);
            $id = self::first($fields, self::ID_FIELDS);
            if ($id === null) {
                Log::warning('automas delivery report without a message id', ['fields' => array_keys($fields), 'result' => $result]);

                continue;
            }
            $providerStatus = self::first($fields, self::STATUS_FIELDS);
            $status = match ($result) {
                'delivered', 'success' => 'DELIVERED',
                'failed', 'fail' => 'FAILED',
                default => $providerStatus !== null ? DeliveryStatus::map($providerStatus) : 'UNKNOWN',
            };
            $out[] = new DeliveryStatus(
                status: $status,
                providerStatus: $providerStatus ?? ($result !== '' ? $result : null),
                errorCode: $status === 'FAILED' && $providerStatus !== null ? "AUTOMAS_DLR_{$providerStatus}" : null,
                description: $status === 'FAILED' ? 'The SMS provider reported the message as not delivered.' : null,
                providerMessageId: $id,
                eventKey: "automas:{$id}:{$status}",
                raw: ['result' => $result] + $item,
            );
        }

        return $out;
    }

    /** @param array<string, mixed> $fields */
    private static function first(array $fields, array $names): ?string
    {
        foreach ($names as $n) {
            $v = $fields[$n] ?? null;
            if (is_scalar($v) && trim((string) $v) !== '') {
                return mb_substr(trim((string) $v), 0, 100);
            }
        }

        return null;
    }
}
