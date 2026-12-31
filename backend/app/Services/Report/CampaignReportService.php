<?php

namespace App\Services\Report;

use App\Auth\TenantContext;
use App\Exceptions\AppException;
use App\Models\Campaign;
use App\Models\Message;
use App\Services\Platform\AuditLogger;
use App\Services\Platform\SettingsService;
use App\Support\DateRange;
use App\Support\Dhaka;
use App\Support\ErrorCode;
use App\Support\Money;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Reports grouped by campaign (dashboard Reports page), the detailed report of one campaign, and
 * live report links customers can share (read-only, phone numbers partly hidden, revocable).
 *
 * Messages without a campaign (API and single sends) form one group with the key "api".
 */
class CampaignReportService
{
    public const PAGE_SIZE = 25;

    public const DETAIL_PAGE_SIZE = 50;

    public const API_GROUP = 'api';

    public function __construct(private readonly AuditLogger $audit, private readonly SettingsService $settings) {}

    private function rangeWhere(Builder $q, DateRange $range): Builder
    {
        return $q->where('createdAt', '>=', $range->from->format('Y-m-d H:i:s.v'))->where('createdAt', '<', $range->to->format('Y-m-d H:i:s.v'));
    }

    private function filtered(TenantContext $ctx, DateRange $range, array $f): Builder
    {
        $q = $this->rangeWhere(Message::query()->where('organizationId', $ctx->organizationId), $range);
        foreach (['campaignId', 'senderValue', 'status', 'to', 'source'] as $k) {
            if (isset($f[$k])) {
                $q->where($k, $f[$k]);
            }
        }

        return $q;
    }

    /** Per-group counters. Cost is net of refunds (what the customer actually paid). */
    private const AGGREGATES = 'COUNT(*) AS recipients, COALESCE(SUM(segments), 0) AS segments,
        COALESCE(SUM(CASE WHEN refundedAt IS NULL THEN cost ELSE 0 END), 0) AS cost,
        SUM(CASE WHEN status = \'DELIVERED\' THEN 1 ELSE 0 END) AS delivered,
        SUM(CASE WHEN status IN (\'FAILED\', \'REJECTED\', \'EXPIRED\') THEN 1 ELSE 0 END) AS failed,
        SUM(CASE WHEN status IN (\'QUEUED\', \'SUBMITTED\', \'UNKNOWN\') THEN 1 ELSE 0 END) AS pending,
        SUM(CASE WHEN status = \'CANCELLED\' THEN 1 ELSE 0 END) AS cancelled,
        MIN(createdAt) AS firstAt, MAX(createdAt) AS lastAt';

    /** Raw DATETIME(3) values are UTC. */
    private static function dbIso(?string $v): ?string
    {
        return $v ? Dhaka::iso(CarbonImmutable::parse($v, 'UTC')) : null;
    }

    /** `cost` is null while platform staff hide it. */
    private function counters(object $r): array
    {
        return [
            'recipients' => (int) $r->recipients, 'segments' => (int) $r->segments, 'cost' => $this->settings->reportCards()['cost'] ? Money::round((string) $r->cost, 2) : null,
            'delivered' => (int) $r->delivered, 'failed' => (int) $r->failed, 'pending' => (int) $r->pending, 'cancelled' => (int) $r->cancelled,
        ];
    }

    /**
     * Campaigns (and the API group) with messages in the range and filters, newest activity first.
     *
     * @return array{rows: list<array<string, mixed>>, total: int, page: int, pageSize: int}
     */
    public function groups(TenantContext $ctx, DateRange $range, array $f, int $page): array
    {
        $ctx->requirePermission('reports:read');
        $total = (int) $this->filtered($ctx, $range, $f)->toBase()->selectRaw("COUNT(DISTINCT COALESCE(campaignId, '-')) AS n")->value('n');
        $rows = $this->filtered($ctx, $range, $f)->toBase()->selectRaw('campaignId, '.self::AGGREGATES)
            ->groupBy('campaignId')->orderByDesc('lastAt')->forPage(max(1, $page), self::PAGE_SIZE)->get();
        $campaigns = Campaign::withTrashed()->whereIn('id', $rows->pluck('campaignId')->filter()->all() ?: ['-'])
            ->get(['id', 'name', 'status', 'kind', 'smsType', 'senderValue', 'startedAt', 'shareToken'])->keyBy('id');

        return [
            'rows' => $rows->map(function ($r) use ($campaigns) {
                $c = $r->campaignId ? $campaigns[$r->campaignId] ?? null : null;

                return [
                    'key' => $r->campaignId ?? self::API_GROUP,
                    'campaign' => $c ? ['id' => $c->id, 'name' => $c->name, 'status' => $c->status->value, 'kind' => $c->kind?->value ?? 'STANDARD', 'smsType' => $c->smsType->value, 'senderValue' => $c->senderValue] : null,
                    'shareToken' => $c?->shareToken,
                    'firstAt' => self::dbIso($r->firstAt),
                    'lastAt' => self::dbIso($r->lastAt),
                ] + $this->counters($r);
            })->values()->all(),
            'total' => $total, 'page' => max(1, $page), 'pageSize' => self::PAGE_SIZE,
        ];
    }

    /**
     * One campaign's report (all its messages, whatever the date), or the API group within a range.
     *
     * @return array{campaign: ?array<string, mixed>, summary: array<string, mixed>, rows: list<array<string, mixed>>, total: int, page: int, pageSize: int}
     */
    public function detail(string $organizationId, ?Campaign $campaign, ?DateRange $range, int $page, bool $shared = false): array
    {
        $base = fn () => $campaign
            ? Message::query()->where('organizationId', $organizationId)->where('campaignId', $campaign->id)
            : $this->rangeWhere(Message::query()->where('organizationId', $organizationId)->whereNull('campaignId'), $range);
        $summary = $base()->toBase()->selectRaw(self::AGGREGATES)->first();
        $page = max(1, $page);
        $showCost = $this->settings->reportCards()['cost'];
        $rows = $base()->orderByDesc('createdAt')->orderByDesc('id')->forPage($page, self::DETAIL_PAGE_SIZE)
            ->get(['id', 'to', 'encoding', 'smsType', 'senderValue', 'segments', 'cost', 'refundedAt', 'status', 'createdAt', 'submittedAt', 'deliveredAt', 'failedAt', 'errorMessage', ...($shared ? ['body'] : [])]);

        return [
            'campaign' => $campaign ? [
                'id' => $campaign->id, 'name' => $campaign->name, 'status' => $campaign->status->value, 'kind' => $campaign->kind?->value ?? 'STANDARD',
                'smsType' => $campaign->smsType->value, 'senderValue' => $campaign->senderValue, 'recipientCount' => (int) $campaign->recipientCount,
                'skippedCount' => (int) $campaign->skippedCount, 'createdAt' => Dhaka::iso($campaign->createdAt), 'startedAt' => Dhaka::iso($campaign->startedAt),
                'completedAt' => Dhaka::iso($campaign->completedAt), 'scheduledAt' => Dhaka::iso($campaign->scheduledAt),
            ] : null,
            'summary' => $this->counters($summary) + ['firstAt' => self::dbIso($summary->firstAt), 'lastAt' => self::dbIso($summary->lastAt)],
            'rows' => $rows->map(fn (Message $m) => [
                'id' => $m->id,
                'time' => Dhaka::iso($m->submittedAt ?? $m->createdAt),
                'to' => $m->to,
                'encoding' => $m->encoding?->value ?? (string) $m->encoding,
                'smsType' => $m->smsType?->value ?? (string) $m->smsType,
                'senderValue' => $m->senderValue,
                'segments' => (int) $m->segments,
                'cost' => $showCost ? Money::round($m->refundedAt ? '0' : (string) $m->cost, 2) : null,
                'refunded' => $m->refundedAt !== null,
                'status' => $m->status->value,
                'error' => $shared ? null : $m->errorMessage,
            ] + ($shared ? ['message' => $m->body] : []))->values()->all(),
            'total' => (int) $summary->recipients, 'page' => $page, 'pageSize' => self::DETAIL_PAGE_SIZE,
        ];
    }

    public function ownedCampaign(TenantContext $ctx, string $id): Campaign
    {
        return Campaign::query()->where('organizationId', $ctx->organizationId)->whereKey($id)->first()
            ?? throw new AppException(ErrorCode::NOT_FOUND, 'Campaign not found.');
    }

    /** Creates the live report link (or returns the existing one). */
    public function share(TenantContext $ctx, string $id): Campaign
    {
        $ctx->requirePermission('reports:export');
        $c = $this->ownedCampaign($ctx, $id);
        if (! $c->shareToken) {
            $c->forceFill(['shareToken' => Str::random(40), 'shareCreatedAt' => now()])->save();
            $this->audit->log('campaign.report_shared', $ctx->actor(), $ctx->organizationId, 'campaign', $id);
        }

        return $c;
    }

    /** Revokes the link: anyone holding it can no longer open the report. */
    public function unshare(TenantContext $ctx, string $id): void
    {
        $ctx->requirePermission('reports:export');
        $c = $this->ownedCampaign($ctx, $id);
        if ($c->shareToken) {
            $c->forceFill(['shareToken' => null, 'shareCreatedAt' => null])->save();
            $this->audit->log('campaign.report_unshared', $ctx->actor(), $ctx->organizationId, 'campaign', $id);
        }
    }

    /** The campaign behind a live report link, or null when the link is unknown or revoked. */
    public function byToken(string $token): ?Campaign
    {
        if (! preg_match('/^[A-Za-z0-9]{40}$/', $token)) {
            return null;
        }

        return Campaign::query()->where('shareToken', $token)->first();
    }

    /** Tells which brand the shared report belongs to (the reseller's for their customers). */
    public static function sharedBy(Campaign $c): array
    {
        $org = DB::table('organizations')->where('id', $c->organizationId)->first(['name']);

        return ['organization' => $org?->name];
    }
}
