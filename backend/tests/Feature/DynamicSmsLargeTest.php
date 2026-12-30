<?php

namespace Tests\Feature;

use App\Jobs\LaunchCampaignJob;
use App\Models\Campaign;
use App\Models\CampaignRecipient;
use App\Models\CampaignUpload;
use App\Models\Contact;
use App\Models\Message;
use App\Services\Campaign\CampaignRunner;
use App\Services\Campaign\DynamicSmsService;
use App\Services\Messaging\WorkerService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\BuildsTenants;
use Tests\TestCase;

/** Dynamic SMS with files too large to hold in memory (docs/20 §Limits). */
class DynamicSmsLargeTest extends TestCase
{
    use BuildsTenants;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(CarbonImmutable::parse('2026-10-07 12:00', 'Asia/Dhaka'));
        config(['smsflow.features.dynamic_sms' => true]);
        Storage::fake('local');
    }

    private function bigTenant(string $balance = '100000', array $org = []): array
    {
        return $this->tenant($balance, 'OWNER', $org + ['dailySendLimit' => 1000000, 'monthlySendLimit' => 1000000]);
    }

    private function csv(int $rows): string
    {
        $csv = "Name,Phone,Call\n";
        for ($i = 0; $i < $rows; $i++) {
            $csv .= sprintf("Customer %d,017%08d,018%08d\n", $i, $i, $i % 50);
        }

        return $csv;
    }

    private function upload(array $t, string $csv)
    {
        return $this->post('/api/v1/app/dynamic-sms/uploads', ['file' => UploadedFile::fake()->createWithContent('list.csv', $csv)], $t['headers'] + ['Accept' => 'application/json']);
    }

    private function body(string $uploadId, array $over = []): array
    {
        return $over + ['uploadId' => $uploadId, 'recipientColumn' => 'Phone', 'smsType' => 'TRANSACTIONAL', 'name' => 'Big',
            'message' => 'Dear {{Name}}, call {{Call}}', 'batchSize' => 100, 'confirmed' => true];
    }

    private function dynamicCampaign(array $t, string $csv, array $attrs = []): Campaign
    {
        $id = $this->upload($t, $csv)->assertCreated()->json('data.id');

        return Campaign::query()->forceCreate($attrs + ['organizationId' => $t['org']->id, 'createdById' => $t['user']->id, 'kind' => 'DYNAMIC', 'name' => 'Big', 'smsType' => 'TRANSACTIONAL',
            'senderValue' => '8809600000000', 'senderType' => 'NON_MASKING', 'message' => 'Dear {{Name}}, call {{Call}}', 'encoding' => 'GSM7', 'segmentsPerMessage' => 1,
            'audience' => ['groupIds' => [], 'numbers' => []], 'status' => 'SCHEDULED', 'estimatedCost' => '1', 'recipientCount' => substr_count($csv, "\n") - 1, 'batchSize' => 100,
            'dynamicConfig' => ['uploadId' => $id, 'recipientColumn' => 'Phone', 'senderColumn' => null, 'defaultSenderId' => '']]);
    }

    public function test_the_composer_shows_the_row_limit_in_force(): void
    {
        config(['smsflow.campaign_processing.maxDynamicRows' => 1234]);
        $this->getJson('/api/v1/app/sms/composer', $this->tenant()['headers'])->assertOk()->assertJsonPath('data.maxDynamicRows', 1234);
    }

    public function test_limits_are_200000_rows_and_50_mb(): void
    {
        $this->assertSame(200000, config('smsflow.campaign_processing.maxDynamicRows'));
        $this->assertSame(50 * 1024 * 1024, config('smsflow.uploads.dynamic_csv_max_bytes'));
        $t = $this->tenant();
        $row = fn (int $i) => sprintf("%s,017%08d,x\n", str_repeat('n', 1024 * 1024), $i);
        $this->upload($t, "Name,Phone,Call\n".implode('', array_map($row, range(1, 11))))->assertCreated()->assertJsonPath('data.rowCount', 11);
    }

    public function test_a_campaign_spanning_several_batches_keeps_every_row_its_own_values(): void
    {
        $t = $this->bigTenant();
        $id = $this->upload($t, $this->csv(4500)."Late duplicate,01700000000,01800000009\nBad,123,01800000009\n")->assertCreated()->assertJsonPath('data.rowCount', 4502)->json('data.id');
        $this->postJson('/api/v1/app/dynamic-sms/preview', $this->body($id, ['offset' => 4490, 'limit' => 20]), $t['headers'])->assertOk()
            ->assertJsonPath('data.total', 4502)->assertJsonCount(12, 'data.rows')->assertJsonPath('data.rows.0.message', 'Dear Customer 4490, call 01800000040')
            ->assertJsonPath('data.rows.10.reason', 'Duplicate of row 2')->assertJsonPath('data.rows.11.status', 'SKIPPED_INVALID')
            ->assertJsonPath('data.stats.valid', 4500)->assertJsonPath('data.stats.duplicates', 1)->assertJsonPath('data.stats.invalid', 1)->assertJsonPath('data.stats.estimatedCost', '1800.00');

        $c = $this->dynamicCampaign($t, $this->csv(4500)."Late duplicate,01700000000,01800000009\nBad,123,01800000009\n");
        $this->assertSame(['launched' => true, 'messages' => 4500], app(CampaignRunner::class)->launch($c->id));
        $this->assertSame(4500, Message::query()->where('campaignId', $c->id)->count());
        $this->assertSame('Dear Customer 4321, call 01800000021', Message::query()->where('campaignId', $c->id)->where('to', '+8801700004321')->value('body'));
        // Ids follow the file, so messages go out in its order.
        $this->assertSame('+8801700000000', Message::query()->where('campaignId', $c->id)->orderBy('id')->value('to'));
        $c->refresh();
        $this->assertSame([4502, 2, 4500, '1800.0000'], [$c->recipientCount, $c->skippedCount, $c->queuedCount, (string) $c->actualCost]);
        $this->assertSame('98200.0000', $this->balance($t['org']));
        $this->assertSame(['Name' => 'Customer 7', 'Call' => '01800000007'], CampaignRecipient::query()->where('campaignId', $c->id)->where('phone', '+8801700000007')->first()->variables);
    }

    public function test_opt_outs_are_found_in_every_batch_of_a_promotional_file(): void
    {
        $t = $this->bigTenant();
        foreach (['+8801700000001', '+8801700004400'] as $phone) {
            Contact::query()->forceCreate(['organizationId' => $t['org']->id, 'phone' => $phone, 'consentStatus' => 'OPTED_OUT', 'tags' => [], 'customFields' => []]);
        }
        $id = $this->upload($t, $this->csv(4500))->json('data.id');
        $this->postJson('/api/v1/app/dynamic-sms/preview', $this->body($id, ['smsType' => 'PROMOTIONAL']), $t['headers'])->assertOk()
            ->assertJsonPath('data.stats.suppressed', 2)->assertJsonPath('data.stats.valid', 4498)->assertJsonPath('data.rows.1.status', 'SKIPPED_SUPPRESSED');
    }

    public function test_memory_use_does_not_grow_with_the_file(): void
    {
        $t = $this->bigTenant();
        $u = CampaignUpload::query()->findOrFail($this->upload($t, $this->csv(20000))->json('data.id'));
        gc_collect_cycles();
        $before = memory_get_usage();
        memory_reset_peak_usage();
        $e = app(DynamicSmsService::class)->evaluate($t['org']->id, $u, $this->body($u->id));
        $this->assertSame(20000, $e['stats']['valid']);
        $this->assertLessThan(12 * 1048576, memory_get_peak_usage() - $before);
    }

    public function test_a_send_over_the_daily_limit_is_refused_at_submit(): void
    {
        $t = $this->bigTenant('100', ['dailySendLimit' => 2]);
        $id = $this->upload($t, $this->csv(3))->json('data.id');
        $this->postJson('/api/v1/app/dynamic-sms/submit', $this->body($id), $t['headers'])->assertJsonPath('error.code', 'DAILY_LIMIT_EXCEEDED');
        $this->assertSame('READY', CampaignUpload::query()->findOrFail($id)->status);
    }

    public function test_a_launch_over_the_daily_limit_charges_and_queues_nothing(): void
    {
        $t = $this->bigTenant('100', ['dailySendLimit' => 2]);
        $c = $this->dynamicCampaign($t, $this->csv(3));
        $this->assertFalse(app(CampaignRunner::class)->launch($c->id)['launched']);
        $this->assertSame('FAILED', $c->refresh()->status->value);
        $this->assertStringContainsString('(0 sent today)', $c->failureReason);
        $this->assertSame([0, 0, '100.0000'], [Message::query()->count(), CampaignRecipient::query()->count(), $this->balance($t['org'])]);
    }

    public function test_a_campaign_cancelled_while_it_starts_stays_cancelled_and_costs_nothing(): void
    {
        $t = $this->bigTenant('100');
        $c = $this->dynamicCampaign($t, $this->csv(3));
        $done = false;
        Campaign::retrieved(function (Campaign $m) use (&$done, $c) {
            if (! $done && $m->id === $c->id && $m->status->value === 'PROCESSING') {
                $done = true;
                Campaign::query()->whereKey($c->id)->update(['status' => 'CANCELLED']);
            }
        });
        $this->assertFalse(app(CampaignRunner::class)->launch($c->id)['launched']);
        $this->assertSame('CANCELLED', $c->refresh()->status->value);
        $this->assertSame([0, '100.0000'], [Message::query()->count(), $this->balance($t['org'])]);
    }

    public function test_a_campaign_still_being_launched_is_not_marked_completed(): void
    {
        $t = $this->bigTenant();
        $c = $this->dynamicCampaign($t, $this->csv(3), ['status' => 'PROCESSING', 'startedAt' => now()]);
        $this->assertSame(0, app(CampaignRunner::class)->finalize());
        $this->assertSame('PROCESSING', $c->refresh()->status->value);
    }

    public function test_an_interrupted_launch_fails_visibly_and_can_be_retried(): void
    {
        $t = $this->bigTenant();
        $c = $this->dynamicCampaign($t, $this->csv(3), ['status' => 'PROCESSING', 'startedAt' => now()->subMinutes(20)]);
        app(CampaignRunner::class)->finalize();
        $c->refresh();
        $this->assertSame('FAILED', $c->status->value);
        $this->assertStringContainsString('Nothing was charged', $c->failureReason);
        app(DynamicSmsService::class)->cleanup();
        $this->postJson("/api/v1/app/campaigns/{$c->id}/retry", [], $t['headers'])->assertStatus(202);
        $this->assertSame(3, Message::query()->where('campaignId', $c->id)->count());
    }

    public function test_the_file_is_kept_until_the_launch_has_finished(): void
    {
        $t = $this->bigTenant();
        $c = $this->dynamicCampaign($t, $this->csv(3), ['status' => 'PROCESSING', 'startedAt' => now()]);
        CampaignUpload::query()->update(['status' => 'USED', 'campaignId' => $c->id]);
        $this->assertSame(0, app(DynamicSmsService::class)->cleanup());
    }

    public function test_large_campaigns_launch_on_their_own_queue_so_other_messages_keep_moving(): void
    {
        $t = $this->bigTenant();
        $big = $this->dynamicCampaign($t, $this->csv(3), ['recipientCount' => 130000]);
        $small = $this->dynamicCampaign($t, $this->csv(3));
        Queue::fake();
        app(WorkerService::class)->tick();
        Queue::assertPushedOn('imports', LaunchCampaignJob::class, fn ($job) => $job->campaignId === $big->id);
        $this->assertSame('SCHEDULED', $big->refresh()->status->value);
        $this->assertNotSame('SCHEDULED', $small->refresh()->status->value);
    }
}
