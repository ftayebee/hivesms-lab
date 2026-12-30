<?php

namespace App\Http\Controllers\Api\V1\Reports;

use App\Exceptions\AppException;
use App\Http\Controllers\Api\V1\ApiController;
use App\Services\Platform\SettingsService;
use App\Services\Report\CampaignReportService;
use App\Services\Report\ReportService;
use App\Support\DateRange;
use App\Support\ErrorCode;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Campaign-grouped reports, one campaign's detailed report, and shareable live report links. */
class CampaignReportController extends ApiController
{
    public function __construct(private readonly CampaignReportService $reports) {}

    /** GET /app/reports/campaign-groups: one row per campaign (and one for API sends) in the range. */
    public function groups(Request $request): JsonResponse
    {
        $range = DateRange::fromQuery($request->query());
        $r = $this->reports->groups($this->tenant($request), $range, ReportService::filters($request->query()), $this->page($request));

        return $this->ok($r['rows'], 200, ['page' => $r['page'], 'pageSize' => $r['pageSize'], 'total' => $r['total'], 'totalPages' => max(1, (int) ceil($r['total'] / $r['pageSize'])), 'range' => $range->toArray()]);
    }

    /** GET /app/reports/campaigns/{id}: detailed report; id "api" = API and single sends in the range. */
    public function show(Request $request, string $id): JsonResponse
    {
        $ctx = $this->tenant($request);
        $ctx->requirePermission('reports:read');
        if ($id === CampaignReportService::API_GROUP) {
            $range = DateRange::fromQuery($request->query());

            return $this->ok($this->reports->detail($ctx->organizationId, null, $range, $this->page($request)) + ['range' => $range->toArray(), 'shareToken' => null]);
        }
        $c = $this->reports->ownedCampaign($ctx, $id);

        return $this->ok($this->reports->detail($ctx->organizationId, $c, null, $this->page($request)) + ['shareToken' => $c->shareToken]);
    }

    /** POST /app/campaigns/{id}/share: creates (or returns) the live report link token. */
    public function share(Request $request, string $id): JsonResponse
    {
        $c = $this->reports->share($this->tenant($request), $id);

        return $this->ok(['shareToken' => $c->shareToken], 200);
    }

    /** DELETE /app/campaigns/{id}/share: revokes the live report link. */
    public function unshare(Request $request, string $id): JsonResponse
    {
        $this->reports->unshare($this->tenant($request), $id);

        return $this->ok(['shareToken' => null]);
    }

    /** GET /public/report-display: which report cards to show (set by platform staff). */
    public function display(SettingsService $settings): JsonResponse
    {
        return $this->ok(['cards' => $settings->reportCards()]);
    }

    /** GET /public/live-reports/{token}: read-only live report, phone numbers partly hidden. */
    public function live(Request $request, string $token): JsonResponse
    {
        $c = $this->reports->byToken($token) ?? throw new AppException(ErrorCode::NOT_FOUND, 'This report link is not valid or has been turned off.');
        $data = $this->reports->detail($c->organizationId, $c, null, $this->page($request), shared: true);
        unset($data['campaign']['id']);

        return $this->ok($data + CampaignReportService::sharedBy($c));
    }
}
