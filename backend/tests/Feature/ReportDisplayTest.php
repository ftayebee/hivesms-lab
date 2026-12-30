<?php

namespace Tests\Feature;

use App\Models\Campaign;
use App\Models\Message;
use App\Services\Platform\SettingsService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\BuildsTenants;
use Tests\TestCase;

/** Admin → Settings → Report cards: what customers see in reports. Cost is hidden until switched on. */
class ReportDisplayTest extends TestCase
{
    use BuildsTenants, RefreshDatabase;

    private const URL = '/api/v1/admin/settings/report-display';

    protected function setUp(): void
    {
        parent::setUp();
        app(SettingsService::class)->clearCache();
    }

    private function cards(array $change = []): array
    {
        return ['cards' => array_merge(['recipients' => true, 'accepted' => true, 'delivered' => true, 'failed' => true, 'pending' => true, 'segments' => true, 'cost' => false], $change)];
    }

    /** @return array{0: array, 1: string} tenant, campaign id (sent, one message) */
    private function sentCampaign(): array
    {
        $t = $this->tenant('100');
        $id = $this->postJson('/api/v1/app/campaigns/submit', ['name' => 'Shown', 'smsType' => 'TRANSACTIONAL', 'message' => 'Hello', 'numbers' => '01712345678'], $t['headers'])
            ->assertStatus(202)->json('data.id');
        $this->assertGreaterThan(0, (float) Message::query()->where('campaignId', $id)->value('cost'));

        return [$t, $id];
    }

    public function test_cost_is_hidden_by_default_and_the_other_cards_show(): void
    {
        $this->assertSame($this->cards()['cards'], $this->getJson('/api/v1/public/report-display')->assertOk()->json('data.cards'));
    }

    public function test_only_settings_managers_change_the_cards(): void
    {
        $this->putJson(self::URL, $this->cards(['cost' => true]), $this->tenant()['headers'])->assertStatus(403);
        $this->putJson(self::URL, $this->cards(['cost' => true]), $this->staff('SUPPORT'))->assertStatus(403);
        $admin = $this->staff('SUPER_ADMIN');
        $this->putJson(self::URL, ['cards' => ['cost' => 'maybe']], $admin)->assertStatus(422);
        $this->putJson(self::URL, $this->cards(['cost' => true, 'pending' => false]), $admin)->assertOk()->assertJsonPath('data.cards.cost', true);
        $this->getJson(self::URL, $admin)->assertOk()->assertJsonPath('data.cards.pending', false);
        $this->getJson('/api/v1/public/report-display')->assertJsonPath('data.cards.pending', false)->assertJsonPath('data.cards.delivered', true);
        $this->assertDatabaseHas('audit_logs', ['action' => 'settings.report_display.update']);
    }

    public function test_hidden_cost_is_left_out_of_reports_shared_links_and_exports(): void
    {
        [$t, $id] = $this->sentCampaign();
        $token = $this->postJson("/api/v1/app/campaigns/{$id}/share", [], $t['headers'])->assertOk()->json('data.shareToken');
        $costs = fn () => [
            $this->getJson('/api/v1/app/reports/campaign-groups?range=7d', $t['headers'])->assertOk()->json('data.0.cost'),
            $this->getJson("/api/v1/app/reports/campaigns/{$id}", $t['headers'])->assertOk()->json('data.summary.cost'),
            $this->getJson("/api/v1/public/live-reports/{$token}")->assertOk()->json('data.summary.cost'),
            $this->getJson("/api/v1/public/live-reports/{$token}")->json('data.rows.0.cost'),
        ];
        $csv = fn (string $url) => $this->get($url, $t['headers'])->assertOk()->streamedContent();

        $this->assertSame([null, null, null, null], $costs());
        foreach (["/api/v1/app/campaigns/{$id}/export", '/api/v1/app/reports/export?range=7d'] as $url) {
            $lines = array_map(fn ($l) => str_getcsv($l, escape: ''), array_values(array_filter(explode("\n", trim($csv($url))))));
            $this->assertNotContains('cost_bdt', $lines[0]);
            $this->assertCount(count($lines[0]), $lines[1]);
        }

        $this->putJson(self::URL, $this->cards(['cost' => true]), $this->staff('SUPER_ADMIN'))->assertOk();
        foreach ($costs() as $cost) {
            $this->assertGreaterThan(0, (float) $cost);
        }
        $this->assertStringContainsString('cost_bdt', $csv("/api/v1/app/campaigns/{$id}/export"));
        $this->assertStringContainsString('cost_bdt', $csv('/api/v1/app/reports/export?range=7d'));
        $this->assertNotNull(Campaign::query()->find($id));
    }
}
