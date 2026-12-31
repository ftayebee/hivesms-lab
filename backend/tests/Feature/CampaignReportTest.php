<?php

namespace Tests\Feature;

use App\Models\Campaign;
use App\Services\Messaging\WorkerService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\BuildsTenants;
use Tests\TestCase;

/** Reports grouped by campaign, a campaign's detailed report, and shared live report links. */
class CampaignReportTest extends TestCase
{
    use BuildsTenants;
    use RefreshDatabase;

    private function launch(array $t, string $name, string $numbers): string
    {
        $id = $this->postJson('/api/v1/app/campaigns/submit', ['name' => $name, 'smsType' => 'TRANSACTIONAL', 'message' => 'Hello there', 'numbers' => $numbers, 'scheduleMode' => 'now'], $t['headers'])->assertStatus(202)->json('data.id');
        app(WorkerService::class)->tick();

        return $id;
    }

    public function test_reports_are_grouped_by_campaign_with_counts_and_cost_and_a_detailed_view(): void
    {
        config(['smsflow.report_cards.cost' => true]); // hidden unless an admin shows it (ReportDisplayTest)
        $t = $this->tenant('10');
        $a = $this->launch($t, 'Alpha', "01712345671\n01712345672\n01712345673");
        $b = $this->launch($t, 'Beta', '01712345674');

        $rows = $this->getJson('/api/v1/app/reports/campaign-groups?range=7d', $t['headers'])->assertOk()->assertJsonPath('meta.total', 2)->json('data');
        $byId = collect($rows)->keyBy('key');
        $this->assertSame(3, $byId[$a]['recipients']);
        $this->assertSame('1.20', $byId[$a]['cost']);
        $this->assertSame('Alpha', $byId[$a]['campaign']['name']);
        $this->assertSame(1, $byId[$b]['recipients']);

        $d = $this->getJson("/api/v1/app/reports/campaigns/{$a}", $t['headers'])->assertOk()
            ->assertJsonPath('data.summary.recipients', 3)->assertJsonPath('data.total', 3)->json('data');
        $row = $d['rows'][0];
        foreach (['time', 'to', 'encoding', 'smsType', 'senderValue', 'segments', 'cost', 'status'] as $k) {
            $this->assertArrayHasKey($k, $row);
        }
        $this->assertStringStartsWith('+8801712', $row['to']);

        // Another organisation cannot open it.
        $other = $this->tenant('10');
        $this->getJson("/api/v1/app/reports/campaigns/{$a}", $other['headers'])->assertStatus(404);
        $this->postJson("/api/v1/app/campaigns/{$a}/share", [], $other['headers'])->assertStatus(404);
    }

    public function test_live_report_links_are_read_only_and_revocable(): void
    {
        $t = $this->tenant('10');
        $id = $this->launch($t, 'Shared', "01712345671\n01712345672");
        $token = $this->postJson("/api/v1/app/campaigns/{$id}/share", [], $t['headers'])->assertOk()->json('data.shareToken');
        $this->assertSame(40, strlen($token));
        // Sharing again keeps the same link.
        $this->assertSame($token, $this->postJson("/api/v1/app/campaigns/{$id}/share", [], $t['headers'])->json('data.shareToken'));

        $live = $this->getJson("/api/v1/public/live-reports/{$token}")->assertOk()
            ->assertJsonPath('data.campaign.name', 'Shared')->assertJsonPath('data.summary.recipients', 2)->json('data');
        $this->assertArrayNotHasKey('id', $live['campaign']);
        $this->assertEqualsCanonicalizing(['+8801712345671', '+8801712345672'], array_column($live['rows'], 'to'));
        $this->assertNull($live['rows'][0]['error']);
        $this->assertSame('Hello there', $live['rows'][0]['message']);

        $this->deleteJson("/api/v1/app/campaigns/{$id}/share", [], $t['headers'])->assertOk();
        $this->assertNull(Campaign::query()->findOrFail($id)->shareToken);
        $this->getJson("/api/v1/public/live-reports/{$token}")->assertStatus(404);
        $this->getJson('/api/v1/public/live-reports/not-a-token')->assertStatus(404);
    }
}
