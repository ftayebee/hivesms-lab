<?php

namespace App\Http\Controllers\Api\V1\WhiteLabel;

use App\Http\Controllers\Api\V1\ApiController;
use App\Models\Organization;
use App\Models\WhiteLabel;
use App\Services\WhiteLabel\WhiteLabelService;
use App\Support\Dhaka;
use App\Support\Money;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/**
 * White labels (docs/26-white-label.md): the public brand lookup by host, and the reseller's own
 * page in the dashboard (apply, branding, their customer prices, their customers' balances).
 */
class WhiteLabelController extends ApiController
{
    public function __construct(private readonly WhiteLabelService $wl) {}

    // ─── Public ───

    /** GET /public/brand?host=sms.example.com → the approved brand on that host, or null. */
    public function brand(Request $request): JsonResponse
    {
        $host = (string) $request->query('host', '');
        $wl = config('smsflow.features.white_label') ? $this->wl->liveForHost($host) : null;

        return $this->ok($wl ? WhiteLabelService::publicShape($wl) : null);
    }

    /**
     * GET /internal/tls-allowed?domain=sms.example.com: the "ask" check of Caddy's on-demand TLS
     * (docker/Caddyfile). 200 lets Caddy fetch a certificate for an approved reseller domain; any
     * other host gets 404, so strangers pointing DNS at us can't make us request certificates.
     */
    public function tlsAllowed(Request $request): JsonResponse
    {
        $domain = (string) $request->query('domain', '');
        $ok = config('smsflow.features.white_label') && $this->wl->liveForHost($domain);

        return response()->json(['allowed' => (bool) $ok], $ok ? 200 : 404);
    }

    /** GET /public/brand/logo/{id}: a brand's logo image (logos are public by nature). */
    public function logo(string $id): Response
    {
        $doc = $this->wl->logo($id);

        return response($doc['body'], 200, [
            'Content-Type' => $doc['contentType'], 'X-Content-Type-Options' => 'nosniff', 'Cache-Control' => 'public, max-age=3600',
        ]);
    }

    // ─── Reseller ───

    /** GET /app/white-label: own request/brand + fees + DNS target, or the reseller of a reseller's customer. */
    public function show(Request $request): JsonResponse
    {
        $ctx = $this->tenant($request);
        $ctx->requirePermission('billing:read');
        $org = Organization::query()->findOrFail($ctx->organizationId, ['id', 'resellerId']);
        $reseller = $org->resellerId ? WhiteLabel::query()->where('organizationId', $org->resellerId)->first() : null;
        $own = $this->wl->forOrganization($ctx->organizationId);
        $fees = $this->wl->fees();

        return $this->ok([
            'eligible' => ! $org->resellerId,
            'whiteLabel' => $own ? WhiteLabelService::customerShape($own) : null,
            'fees' => $fees,
            'quotes' => ['OWNED' => WhiteLabelService::quote($fees, 'OWNED'), 'PURCHASE' => WhiteLabelService::quote($fees, 'PURCHASE')],
            'wholesale' => $org->resellerId ? null : $this->wl->wholesale($ctx->organizationId),
            'dns' => $this->wl->dnsTargets(),
            'reseller' => $reseller ? [
                'brandName' => $reseller->brandName, 'supportEmail' => $reseller->supportEmail, 'supportPhone' => $reseller->supportPhone,
                'paymentInstructions' => $reseller->paymentInstructions,
            ] : null,
        ]);
    }

    /** POST /app/white-label (multipart): apply, or apply again after a rejection/cancellation. */
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate(self::brandRules() + [
            'domain' => ['required', 'string', 'max:253'],
            'domainOption' => ['required', 'in:OWNED,PURCHASE'],
            'note' => ['nullable', 'string', 'max:1000'],
            'customerMaskingRate' => ['required', 'numeric', 'min:0', 'max:100'],
            'customerNonMaskingRate' => ['required', 'numeric', 'min:0', 'max:100'],
        ], self::messages());
        $wl = $this->wl->submit($this->tenant($request), $data, $request->file('logo'));

        return $this->ok(WhiteLabelService::customerShape($wl), 201, ['message' => "Request submitted. We'll verify {$wl->domain} and let you know."]);
    }

    public function cancel(Request $request): JsonResponse
    {
        return $this->ok(WhiteLabelService::customerShape($this->wl->cancel($this->tenant($request))), 200, ['message' => 'Request cancelled.']);
    }

    /** POST /app/white-label/branding (multipart, so a logo can come along). */
    public function branding(Request $request): JsonResponse
    {
        $data = $request->validate(self::brandRules(), self::messages());

        return $this->ok(WhiteLabelService::customerShape($this->wl->updateBranding($this->tenant($request), $data, $request->file('logo'))), 200, ['message' => 'Branding saved.']);
    }

    public function pricing(Request $request): JsonResponse
    {
        $data = $request->validate([
            'customerMaskingRate' => ['required', 'numeric', 'min:0', 'max:100'],
            'customerNonMaskingRate' => ['required', 'numeric', 'min:0', 'max:100'],
        ], self::messages());
        $wl = $this->wl->updatePricing($this->tenant($request), (string) $data['customerMaskingRate'], (string) $data['customerNonMaskingRate']);

        return $this->ok(WhiteLabelService::customerShape($wl), 200, ['message' => 'Prices saved. They apply to messages your customers send from now on.']);
    }

    public function reactivate(Request $request): JsonResponse
    {
        return $this->ok(WhiteLabelService::customerShape($this->wl->reactivate($this->tenant($request))), 200, ['message' => 'Your white label is live again.']);
    }

    public function customers(Request $request): JsonResponse
    {
        $q = $request->validate(['q' => ['nullable', 'string', 'max:100']]);
        $ctx = $this->tenant($request);
        $page = $this->wl->customers($ctx, $this->page($request), $q['q'] ?? null);
        $shared = $this->wl->sharedSenderIds($ctx->organizationId, $page->getCollection()->pluck('id')->all());

        return $this->ok($page->getCollection()->map(fn (Organization $o) => [
            'id' => $o->id, 'name' => $o->name, 'status' => $o->status->value, 'billingEmail' => $o->billingEmail, 'sharedSenderIds' => $shared[$o->id] ?? [],
            'balance' => Money::round((string) ($o->wallet?->balance ?? '0'), 4), 'createdAt' => Dhaka::iso($o->createdAt),
        ])->values(), 200, ['page' => $page->currentPage(), 'pageSize' => $page->perPage(), 'total' => $page->total(), 'totalPages' => $page->lastPage()]);
    }

    /** GET /app/white-label/sender-ids: the reseller's approved sender IDs they can share. */
    public function senderIds(Request $request): JsonResponse
    {
        return $this->ok($this->wl->shareableSenderIds($this->tenant($request)));
    }

    /** PUT /app/white-label/customers/{id}/sender-ids {senderIds: [...]}: the complete new set. */
    public function shareSenderIds(Request $request, string $id): JsonResponse
    {
        $data = $request->validate(['senderIds' => ['present', 'array', 'max:50'], 'senderIds.*' => ['string', 'max:36']]);
        $r = $this->wl->shareSenderIds($this->tenant($request), $id, array_values($data['senderIds']));

        return $this->ok($r, 200, ['message' => 'Sender IDs saved.']);
    }

    public function adjustCustomer(Request $request, string $id): JsonResponse
    {
        $data = $request->validate([
            'direction' => ['required', 'in:CREDIT,DEBIT'],
            'amount' => ['required', 'numeric', 'min:1', 'max:10000000'],
            'note' => ['nullable', 'string', 'max:200'],
        ], ['amount.*' => 'Enter an amount of at least BDT 1.']);
        $r = $this->wl->adjustCustomer($this->tenant($request), $id, $data['direction'], (string) $data['amount'], trim((string) ($data['note'] ?? '')));

        return $this->ok($r, 200, ['message' => ($data['direction'] === 'CREDIT' ? 'Added ' : 'Deducted ').Money::formatBdt($r['amount']).'.']);
    }

    /** @return array<string, list<string>> */
    private static function brandRules(): array
    {
        return [
            'brandName' => ['required', 'string', 'min:2', 'max:80'],
            'primaryColor' => ['nullable', 'string', 'regex:/^#[0-9a-fA-F]{6}$/'],
            'supportEmail' => ['nullable', 'string', 'max:254', 'email:rfc'],
            'supportPhone' => ['nullable', 'string', 'max:40'],
            'paymentInstructions' => ['nullable', 'string', 'max:2000'],
            'logo' => ['nullable', 'file'],
        ];
    }

    /** @return array<string, string> */
    private static function messages(): array
    {
        return [
            'brandName.*' => 'Enter a brand name (2 to 80 characters).',
            'primaryColor.regex' => 'Pick a colour like #0f766e.',
            'supportEmail.*' => 'Enter a valid support email.',
            'domain.required' => 'Enter the domain your customers will use.',
            'domainOption.*' => 'Tell us whether you already own the domain.',
            'customerMaskingRate.*' => 'Enter your masking price per SMS.',
            'customerNonMaskingRate.*' => 'Enter your non-masking price per SMS.',
        ];
    }
}
