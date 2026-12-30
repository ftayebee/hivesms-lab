<?php

namespace Tests\Feature;

use App\Models\Campaign;
use App\Models\Message;
use App\Services\Messaging\DispatcherService;
use App\Services\Platform\SettingsService;
use App\Services\Sms\Providers\AutomasSmsProvider;
use App\Services\Sms\SendSmsInput;
use App\Services\Sms\SmsProviderManager;
use App\Services\Sms\WebhookRequest;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Factory;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Tests\Concerns\BuildsTenants;
use Tests\TestCase;

class AutomasProviderTest extends TestCase
{
    use BuildsTenants;
    use RefreshDatabase;

    private const URL = 'api.automas.com.bd/*';

    private function provider(string $key = 'k'): AutomasSmsProvider
    {
        return new AutomasSmsProvider($key);
    }

    private function input(string $to = '+8801712345678', string $message = 'Hello', string $encoding = 'GSM7'): SendSmsInput
    {
        return new SendSmsInput('r1', $to, $message, 'BRAND', 'MASKING', 'TRANSACTIONAL', $encoding);
    }

    /** @param array<string, mixed> $entry */
    private function reply(array $entry): void
    {
        Http::fake([self::URL => Http::response(['response' => [$entry]])]);
    }

    public function test_form_posts_the_documented_parameters_and_keeps_the_key_out_of_the_url(): void
    {
        $this->reply(['status' => 0, 'id' => 296334, 'msisdn' => '8801712345678']);
        $r = $this->provider()->send($this->input());
        $this->assertTrue($r->ok);
        $this->assertSame('296334', $r->providerMessageId);
        Http::assertSent(fn (Request $q) => $q->url() === 'https://api.automas.com.bd/smsapiv3' && $q->isForm()
            && $q->data() === ['apikey' => 'k', 'sender' => 'BRAND', 'msisdn' => '8801712345678', 'smstext' => 'Hello']);
    }

    public function test_sets_the_unicode_flags_for_bangla_and_sends_the_text_intact(): void
    {
        $this->reply(['status' => 0, 'id' => 1]);
        $this->provider()->send($this->input(message: 'পরীক্ষা', encoding: 'UCS2'));
        Http::assertSent(fn (Request $q) => $q['smstext'] === 'পরীক্ষা' && ! isset($q['type']) && $q['smsformat'] === '8');
    }

    public function test_marks_multi_part_messages_as_long(): void
    {
        $this->reply(['status' => 0, 'id' => 1]);
        $this->provider()->send($this->input(message: str_repeat('a', 161)));
        Http::assertSent(fn (Request $q) => $q['type'] === 'long' && ! isset($q['smsformat']));

        Http::swap(new Factory);
        $this->reply(['status' => 0, 'id' => 1]);
        $this->provider()->send($this->input(message: str_repeat('প', 71), encoding: 'UCS2'));
        Http::assertSent(fn (Request $q) => $q['type'] === 'long' && $q['smsformat'] === '8');

        Http::swap(new Factory);
        $this->reply(['status' => 0, 'id' => 1]);
        $this->provider()->send($this->input(message: str_repeat('a', 160)));
        Http::assertSent(fn (Request $q) => ! isset($q['type']));
    }

    public function test_does_not_mistake_a_failed_send_for_success_even_though_it_carries_an_id(): void
    {
        // Recorded from the live API with a deliberately invalid key.
        Http::fake([self::URL => Http::response('{"response":[{"status":106,"id":165804,"msisdn":"8801700000000"}]}')]);
        $r = $this->provider()->send($this->input('+8801700000000'));
        $this->assertFalse($r->ok);
        $this->assertTrue($r->retryable);
        $this->assertSame('AUTOMAS_106', $r->errorCode);
    }

    public function test_message_faults_are_final_and_account_problems_retry(): void
    {
        foreach ([101, 102, 105, 110, 111] as $status) {
            Http::swap(new Factory);
            $this->reply(['status' => $status, 'id' => 1]);
            $r = $this->provider()->send($this->input());
            $this->assertTrue(! $r->ok && ! $r->retryable && ! $r->unconfirmed, "status {$status}");
            $this->assertSame("AUTOMAS_{$status}", $r->errorCode);
        }
        foreach ([103, 104, 106, 107, 108, 109, 1000, 2000, 2300, 2400, 3000, 3300, 4000] as $status) {
            Http::swap(new Factory);
            $this->reply(['status' => $status, 'id' => 1]);
            $r = $this->provider()->send($this->input());
            $this->assertTrue(! $r->ok && $r->retryable, "status {$status}");
        }
    }

    public function test_accepts_a_numeric_status_sent_as_a_string(): void
    {
        $this->reply(['status' => '0', 'id' => 7]);
        $r = $this->provider()->send($this->input());
        $this->assertTrue($r->ok);
        $this->assertSame('7', $r->providerMessageId);
    }

    public function test_undocumented_statuses_and_unreadable_replies_are_never_resent(): void
    {
        foreach ([Http::response(['response' => [['status' => 9999, 'id' => 1]]]), Http::response('<html>oops</html>'), Http::response('[]'), Http::response('Internal Server Error', 500)] as $reply) {
            Http::swap(new Factory);
            Http::fake([self::URL => $reply]);
            $r = $this->provider()->send($this->input());
            $this->assertTrue(! $r->ok && $r->unconfirmed && ! $r->retryable);
        }
    }

    public function test_retries_only_when_the_message_certainly_did_not_arrive(): void
    {
        Http::fake([self::URL => Http::response('down', 503)]);
        $r = $this->provider()->send($this->input());
        $this->assertTrue($r->retryable);
        $this->assertSame('HTTP_503', $r->errorCode);

        Http::swap(new Factory);
        Http::fake([self::URL => fn () => throw new ConnectionException('cURL error 7: Failed to connect to api.automas.com.bd port 443')]);
        $this->assertSame('NETWORK_ERROR', $this->provider()->send($this->input())->errorCode);

        Http::swap(new Factory);
        Http::fake([self::URL => fn () => throw new ConnectionException('cURL error 28: Operation timed out after 15000 milliseconds with 0 bytes received')]);
        $this->assertTrue($this->provider()->send($this->input())->unconfirmed);
    }

    public function test_keeps_bulk_results_in_input_order(): void
    {
        Http::fake(fn (Request $q) => Http::response(['response' => [['status' => 0, 'id' => $q['msisdn']]]]));
        $numbers = array_map(fn ($i) => '+88017123456'.str_pad((string) $i, 2, '0', STR_PAD_LEFT), range(0, 11));
        $results = $this->provider()->sendBulk(array_map(fn ($n) => $this->input($n), $numbers));
        $this->assertSame(array_map(fn ($n) => ltrim($n, '+'), $numbers), array_map(fn ($r) => $r->providerMessageId, $results));
    }

    public function test_reports_missing_configuration_without_calling_the_network(): void
    {
        Http::fake();
        $r = $this->provider('')->send($this->input());
        $this->assertTrue(! $r->ok && $r->retryable);
        $this->assertSame('PROVIDER_NOT_CONFIGURED', $r->errorCode);
        Http::assertNothingSent();
    }

    public function test_is_never_polled_and_refuses_webhooks_without_the_secret(): void
    {
        $this->assertFalse($this->provider()->hasDeliveryReports());
        $this->assertFalse($this->provider()->verifyWebhook(new WebhookRequest([], '{}', [])));
        $this->assertFalse($this->provider()->verifyWebhook(new WebhookRequest([], '{}', ['token' => ''])));
        $withSecret = new AutomasSmsProvider('k', 15, 's3cret');
        $this->assertFalse($withSecret->verifyWebhook(new WebhookRequest([], '{}', ['token' => 'wrong'])));
        $this->assertTrue($withSecret->verifyWebhook(new WebhookRequest([], '{}', ['token' => 's3cret'])));
    }

    public function test_parses_dlr_pushes_from_the_success_and_fail_urls_in_any_shape(): void
    {
        $p = new AutomasSmsProvider('k', 15, 's');
        $get = $p->parseDeliveryWebhook(new WebhookRequest([], '', ['token' => 's', 'result' => 'delivered', 'MsgID' => '296334', 'msisdn' => '8801712345678']));
        $this->assertSame([['DELIVERED', '296334']], array_map(fn ($e) => [$e->status, $e->providerMessageId], $get));

        $form = $p->parseDeliveryWebhook(new WebhookRequest(['content-type' => 'application/x-www-form-urlencoded'], 'smsid=7&status=UNDELIV', ['token' => 's', 'result' => 'failed']));
        $this->assertSame('FAILED', $form[0]->status);
        $this->assertSame('AUTOMAS_DLR_UNDELIV', $form[0]->errorCode);

        $json = $p->parseDeliveryWebhook(new WebhookRequest(['content-type' => 'application/json'], '{"response":[{"id":1,"status":"DELIVRD"},{"id":2,"status":"UNDELIV"}]}', ['token' => 's']));
        $this->assertSame(['DELIVERED', 'FAILED'], array_map(fn ($e) => $e->status, $json));

        // No id: nothing to apply (the field names are logged so the format can be learned).
        $this->assertSame([], $p->parseDeliveryWebhook(new WebhookRequest([], '', ['token' => 's', 'result' => 'delivered', 'foo' => 'bar'])));
    }

    public function test_accepted_messages_count_as_delivered_per_batch_when_switched_on(): void
    {
        config(['smsflow.sms.provider' => 'automas', 'smsflow.sms.provider_api_key' => 'k', 'smsflow.sms.provider_webhook_secret' => 'dlr-secret']);
        app(SettingsService::class)->clearCache();
        config(['smsflow.sms.inline_dispatch_max' => 0]); // launch only queues: the batches are run below
        $n = 600;
        // The 25th number is refused by Automas: it stays failed and refunded.
        Http::fake([self::URL => function ($request) use (&$n) {
            return Http::response(['response' => [['status' => str_ends_with($request['msisdn'], '25') ? 105 : 0, 'id' => ++$n]]]);
        }]);
        $url = '/api/v1/admin/settings/report-display';
        $cards = ['cards' => app(SettingsService::class)->reportCards()];
        $admin = $this->staff('SUPER_ADMIN');
        $this->getJson($url, $admin)->assertOk()->assertJsonPath('data.acceptedAsDelivered', false);
        $this->putJson($url, $cards + ['acceptedAsDelivered' => true], $admin)->assertOk()->assertJsonPath('data.acceptedAsDelivered', true);
        // Saving only the cards leaves the switch alone.
        $this->putJson($url, $cards, $admin)->assertOk()->assertJsonPath('data.acceptedAsDelivered', true);

        $t = $this->tenant('100');
        $numbers = implode("\n", array_map(fn ($i) => '017123456'.sprintf('%02d', $i), range(1, 25)));
        $id = $this->postJson('/api/v1/app/campaigns/submit', ['name' => 'Batches', 'smsType' => 'TRANSACTIONAL', 'message' => 'Hello', 'numbers' => $numbers, 'batchSize' => 10], $t['headers'])->assertStatus(202)->json('data.id');
        $seen = [];
        for ($i = 0; $i < 3; $i++) {
            app(DispatcherService::class)->processCampaignBatches(1);
            $seen[] = $this->getJson("/api/v1/app/campaigns/{$id}/progress", $t['headers'])->assertOk()->json('data.progress');
        }
        $this->assertSame([10, 20, 25], array_map(fn ($p) => $p['delivered'] + $p['failed'], $seen));
        $this->assertSame([24, 1], [$seen[2]['delivered'], $seen[2]['failed']]);
        $c = Campaign::query()->findOrFail($id);
        $this->assertSame([24, 1], [$c->deliveredCount, $c->failedCount]);

        // A real failure report still wins over an assumed delivery, once.
        $m = Message::query()->where('campaignId', $id)->where('status', 'DELIVERED')->firstOrFail();
        foreach ([1, 0] as $applied) {
            $this->getJson("/api/v1/webhooks/sms/automas?token=dlr-secret&result=failed&msgid={$m->providerMessageId}")->assertOk()->assertJsonPath('applied', $applied);
        }
        $m->refresh();
        $this->assertSame('FAILED', $m->status->value);
        $this->assertNull($m->deliveredAt);
        $this->assertNotNull($m->refundedAt);
        $c->refresh();
        $this->assertSame([23, 2], [$c->deliveredCount, $c->failedCount]);
    }

    public function test_only_an_accepted_reply_with_an_id_counts_as_delivered(): void
    {
        config(['smsflow.sms.provider' => 'automas', 'smsflow.sms.provider_api_key' => 'k', 'smsflow.accepted_as_delivered' => true]);
        app(SettingsService::class)->clearCache();
        // Recorded from Automas: a refused message carries an id as well.
        $replies = ['01712345671' => ['status' => 0, 'id' => 16459296], '01712345672' => ['status' => 0], '01712345673' => ['status' => 105, 'id' => 15564106]];
        Http::fake([self::URL => fn ($request) => Http::response(['response' => [$replies['0'.substr($request['msisdn'], 3)]]])]);
        $k = $this->apiKey($this->tenant('10')['org']);
        $ids = array_map(fn ($to) => $this->postJson('/api/v1/sms/send', ['to' => (string) $to, 'message' => 'one'], $k['headers'])->assertStatus(202)->json('data.message_id'), array_keys($replies));
        app(DispatcherService::class)->processQueue();
        $this->assertSame(['DELIVERED', 'SUBMITTED', 'REJECTED'], array_map(fn ($id) => Message::query()->findOrFail($id)->status->value, $ids));
    }

    public function test_a_confirmed_delivery_is_never_overwritten_by_a_later_failure(): void
    {
        config(['smsflow.sms.provider' => 'automas', 'smsflow.sms.provider_api_key' => 'k', 'smsflow.sms.provider_webhook_secret' => 'dlr-secret', 'smsflow.accepted_as_delivered' => true]);
        app(SettingsService::class)->clearCache();
        Http::fake([self::URL => Http::response(['response' => [['status' => 0, 'id' => 701]]])]);
        $k = $this->apiKey($this->tenant('10')['org']);
        $this->postJson('/api/v1/sms/send', ['to' => '01712345678', 'message' => 'one'], $k['headers'])->assertStatus(202);
        app(DispatcherService::class)->processQueue();
        $this->getJson('/api/v1/webhooks/sms/automas?token=dlr-secret&result=delivered&msgid=701')->assertOk();
        $this->getJson('/api/v1/webhooks/sms/automas?token=dlr-secret&result=failed&msgid=701')->assertOk()->assertJsonPath('applied', 0);
        $this->assertSame('DELIVERED', Message::query()->where('providerMessageId', '701')->sole()->status->value);
    }

    public function test_a_dlr_push_moves_the_message_to_delivered_or_failed(): void
    {
        config(['smsflow.sms.provider' => 'automas', 'smsflow.sms.provider_api_key' => 'k', 'smsflow.sms.provider_webhook_secret' => 'dlr-secret']);
        app(SettingsService::class)->clearCache();
        Http::fake([self::URL => Http::sequence()->push(['response' => [['status' => 0, 'id' => 501]]])->push(['response' => [['status' => 0, 'id' => 502]]])]);

        $t = $this->tenant('10');
        $k = $this->apiKey($t['org']);
        $this->postJson('/api/v1/sms/send', ['to' => '01712345678', 'message' => 'one'], $k['headers'])->assertStatus(202);
        $this->postJson('/api/v1/sms/send', ['to' => '01712345679', 'message' => 'two'], $k['headers'])->assertStatus(202);
        app(DispatcherService::class)->processQueue();

        $this->getJson('/api/v1/webhooks/sms/automas?result=delivered&msgid=501')->assertStatus(401);
        $this->getJson('/api/v1/webhooks/sms/automas?token=dlr-secret&result=delivered&msgid=501')->assertOk()->assertJsonPath('applied', 1);
        $this->postJson('/api/v1/webhooks/sms/automas?token=dlr-secret&result=failed', ['id' => '502', 'status' => 'UNDELIV'])->assertOk()->assertJsonPath('applied', 1);
        // A replayed push changes nothing.
        $this->getJson('/api/v1/webhooks/sms/automas?token=dlr-secret&result=delivered&msgid=501')->assertOk()->assertJsonPath('applied', 0);

        // By Automas id: two messages queued in the same millisecond go out in either order.
        $status = fn (string $id) => Message::query()->where('providerMessageId', $id)->sole()->status->value;
        $this->assertSame(['DELIVERED', 'FAILED'], [$status('501'), $status('502')]);
    }

    public function test_is_registered_and_resolved_from_settings_with_the_stored_key(): void
    {
        config(['smsflow.sms.provider' => 'automas', 'smsflow.sms.provider_api_key' => 'env-key']);
        app(SettingsService::class)->clearCache();
        $manager = app(SmsProviderManager::class);
        $this->assertTrue($manager->has('automas'));
        $this->assertSame('automas', $manager->sendingProvider()->key());
    }

    public function test_sent_messages_stay_submitted_instead_of_expiring_after_72_hours(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-10-07 12:00', 'Asia/Dhaka'));
        config(['smsflow.sms.provider' => 'automas', 'smsflow.sms.provider_api_key' => 'k']);
        app(SettingsService::class)->clearCache();
        $this->reply(['status' => 0, 'id' => 42]);

        $t = $this->tenant('10');
        $k = $this->apiKey($t['org']);
        $id = $this->postJson('/api/v1/sms/send', ['to' => '01712345678', 'message' => 'hello'], $k['headers'])->assertStatus(202)->json('data.message_id');
        $dispatcher = app(DispatcherService::class);
        $dispatcher->processQueue();
        $this->assertSame('SUBMITTED', Message::query()->find($id)->status->value);

        $this->travel(73)->hours();
        $this->assertSame(['checked' => 0, 'updated' => 0], $dispatcher->pollDeliveryStatuses());
        $this->assertSame('SUBMITTED', Message::query()->find($id)->status->value);
    }
}
