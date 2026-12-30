<?php

namespace App\Services\WhiteLabel;

use App\Auth\AdminContext;
use App\Auth\TenantContext;
use App\Exceptions\AppException;
use App\Models\Organization;
use App\Models\SenderId;
use App\Models\WhiteLabel;
use App\Services\Platform\AuditLogger;
use App\Services\Platform\NotificationService;
use App\Services\Platform\SettingsService;
use App\Services\SenderId\DocumentStorage;
use App\Services\Sms\SmsCostCalculator;
use App\Services\Wallet\WalletService;
use App\Support\Dhaka;
use App\Support\ErrorCode;
use App\Support\Money;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Throwable;

/**
 * White-label resellers (docs/26-white-label.md).
 *
 * A customer applies with a brand name, a domain (one they own, or one we buy for them) and the
 * per-SMS prices they will charge their own customers. They see what we charge before applying:
 * a one-off setup fee, the domain fee when we buy it, and a monthly fee. Staff verify the request;
 * approval takes the setup fees and the first month from the reseller's wallet and puts the brand
 * live on its domain. Customers who sign up on that domain belong to the reseller: they pay the
 * reseller's prices and the reseller pays ours (ResellerBilling).
 */
class WhiteLabelService
{
    public const LIVE = ['APPROVED', 'SUSPENDED'];

    /** Statuses that hold a domain: nobody else can apply for it meanwhile. */
    public const HOLDS_DOMAIN = ['PENDING', 'APPROVED', 'SUSPENDED'];

    public function __construct(
        private readonly SettingsService $settings,
        private readonly SmsCostCalculator $pricing,
        private readonly WalletService $wallet,
        private readonly DocumentStorage $storage,
        private readonly AuditLogger $audit,
        private readonly NotificationService $notifications,
    ) {}

    // ─── Fees and DNS ───

    /** @return array{setupFee: string, monthlyFee: string, domainFee: string} */
    public function fees(): array
    {
        $d = config('smsflow.white_label');
        $o = $this->settings->get('white_label.fees');
        $o = is_array($o) ? $o : [];

        return [
            'setupFee' => Money::round((string) ($o['setupFee'] ?? $d['setup_fee']), 2),
            'monthlyFee' => Money::round((string) ($o['monthlyFee'] ?? $d['monthly_fee']), 2),
            'domainFee' => Money::round((string) ($o['domainFee'] ?? $d['domain_fee']), 2),
        ];
    }

    /** @param array{setupFee: string, monthlyFee: string, domainFee: string} $fees */
    public function saveFees(AdminContext $admin, array $fees): array
    {
        $before = $this->fees();
        $after = array_map(fn ($v) => Money::round((string) $v, 2), $fees);
        $this->settings->set('white_label.fees', $after, $admin->userId);
        $this->audit->log('admin.white_label.fees_update', $admin->actor(), null, 'setting', null, ['before' => $before, 'after' => $after], $admin->ip, $admin->userAgent);

        return $this->fees();
    }

    /** @return array{cname: ?string, ip: ?string} */
    public function dnsTargets(): array
    {
        $cname = trim((string) config('smsflow.white_label.dns_cname'));
        if ($cname === '') {
            $cname = (string) parse_url((string) config('smsflow.frontend_url'), PHP_URL_HOST);
        }
        $ip = trim((string) config('smsflow.white_label.dns_ip'));

        return ['cname' => $cname !== '' ? $cname : null, 'ip' => $ip !== '' ? $ip : null];
    }

    /** What the applicant pays: setup (+ domain when we buy it) now, then the monthly fee. */
    public static function quote(array $fees, string $domainOption): array
    {
        $domain = $domainOption === 'PURCHASE' ? $fees['domainFee'] : '0.00';
        $dueNow = Money::round(Money::add(Money::add($fees['setupFee'], $domain), $fees['monthlyFee']), 2);

        return ['setupFee' => $fees['setupFee'], 'domainFee' => Money::round($domain, 2), 'monthlyFee' => $fees['monthlyFee'], 'dueOnApproval' => $dueNow];
    }

    // ─── Domains ───

    /** Lower-case host name without scheme, path, port or a leading "www.", or null when not a valid public domain. */
    public static function normalizeDomain(?string $value): ?string
    {
        $v = strtolower(trim((string) $value));
        $v = preg_replace('#^[a-z][a-z0-9+.-]*://#', '', $v) ?? '';
        $v = explode('/', $v, 2)[0];
        $v = explode(':', $v, 2)[0];
        $v = rtrim($v, '.');
        if (str_starts_with($v, 'www.')) {
            $v = substr($v, 4);
        }
        if (strlen($v) > 253 || ! preg_match('/^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/', $v)) {
            return null;
        }

        return $v;
    }

    /** Hosts of this platform itself: they can never become a reseller's domain. */
    private function isPlatformDomain(string $domain): bool
    {
        foreach ((array) config('cors.allowed_origins') as $url) {
            $host = self::normalizeDomain((string) parse_url(trim($url), PHP_URL_HOST));
            if ($host && ($domain === $host || str_ends_with($domain, ".{$host}") || str_ends_with($host, ".{$domain}"))) {
                return true;
            }
        }

        return false;
    }

    /** The approved brand serving this host, if any (public: brand lookup on every page). */
    public function liveForHost(?string $host): ?WhiteLabel
    {
        $domain = self::normalizeDomain($host);
        if (! $domain) {
            return null;
        }

        return WhiteLabel::query()->where('domain', $domain)->where('status', 'APPROVED')->first();
    }

    // ─── Reseller (dashboard) ───

    public function forOrganization(string $organizationId): ?WhiteLabel
    {
        return WhiteLabel::query()->where('organizationId', $organizationId)->first();
    }

    /** Wholesale = the reseller's own plan: their customers can never be priced below it. */
    public function wholesale(string $organizationId): array
    {
        $plan = $this->pricing->planFor($organizationId);

        return [
            'maskingRate' => Money::round(SmsCostCalculator::rateFor($plan, 'TRANSACTIONAL', 'MASKING'), 4),
            'nonMaskingRate' => Money::round(SmsCostCalculator::rateFor($plan, 'TRANSACTIONAL', 'NON_MASKING'), 4),
        ];
    }

    /**
     * @param  array{brandName: string, domain: string, domainOption: string, primaryColor?: ?string, supportEmail?: ?string, supportPhone?: ?string, paymentInstructions?: ?string, note?: ?string, customerMaskingRate: string, customerNonMaskingRate: string}  $data
     */
    public function submit(TenantContext $ctx, array $data, ?UploadedFile $logo): WhiteLabel
    {
        $ctx->requirePermission('billing:manage');
        $ctx->assertActive();
        $org = Organization::query()->findOrFail($ctx->organizationId, ['id', 'name', 'resellerId']);
        if ($org->resellerId) {
            throw new AppException(ErrorCode::FORBIDDEN, 'Accounts created on a white-label site cannot apply for their own white label.');
        }
        $existing = $this->forOrganization($org->id);
        if ($existing && in_array($existing->status, self::HOLDS_DOMAIN, true)) {
            throw new AppException(ErrorCode::CONFLICT, $existing->status === 'PENDING' ? 'Your white-label request is already being reviewed.' : 'You already have a white label.');
        }
        $domain = self::normalizeDomain($data['domain']);
        if (! $domain) {
            throw new AppException(ErrorCode::VALIDATION_ERROR, 'Enter a domain name like sms.yourcompany.com.', ['field' => 'domain']);
        }
        if ($this->isPlatformDomain($domain)) {
            throw new AppException(ErrorCode::VALIDATION_ERROR, 'That domain belongs to this platform. Use your own domain.', ['field' => 'domain']);
        }
        $taken = WhiteLabel::query()->where('domain', $domain)->whereIn('status', self::HOLDS_DOMAIN)->where('organizationId', '!=', $org->id)->exists();
        if ($taken) {
            throw new AppException(ErrorCode::CONFLICT, 'Another account has already requested that domain.', ['field' => 'domain']);
        }
        $this->assertRates($org->id, $data['customerMaskingRate'], $data['customerNonMaskingRate']);

        $fees = $this->fees();
        $stored = $logo ? $this->storeLogo($org->id, $logo) : null;
        // One row per organisation: a new application after a cancelled or rejected one reuses it, so it must
        // read as a new request (submitted now, nothing from the old review) rather than the old one reopened.
        $wl = $existing ?? new WhiteLabel;
        $oldLogo = $wl->logoPath;
        if ($existing) {
            $wl->forceFill(['createdAt' => now()]);
        }
        $wl->forceFill([
            'organizationId' => $org->id,
            'status' => 'PENDING',
            'brandName' => trim($data['brandName']),
            'domain' => $domain,
            'domainOption' => $data['domainOption'],
            'primaryColor' => self::color($data['primaryColor'] ?? null),
            'supportEmail' => self::blank($data['supportEmail'] ?? null),
            'supportPhone' => self::blank($data['supportPhone'] ?? null),
            'paymentInstructions' => self::blank($data['paymentInstructions'] ?? null),
            'note' => self::blank($data['note'] ?? null),
            'customerMaskingRate' => Money::round($data['customerMaskingRate'], 4),
            'customerNonMaskingRate' => Money::round($data['customerNonMaskingRate'], 4),
            'setupFee' => $fees['setupFee'],
            'domainFee' => $data['domainOption'] === 'PURCHASE' ? $fees['domainFee'] : '0',
            'monthlyFee' => $fees['monthlyFee'],
            'reviewNote' => null, 'reviewedById' => null, 'reviewedAt' => null, 'suspendedBy' => null,
        ] + ($stored ? ['logoPath' => $stored['key'], 'logoContentType' => $stored['contentType']] : []))->save();
        if ($stored && $oldLogo) {
            $this->storage->delete($oldLogo);
        }

        $this->audit->log('white_label.submit', $ctx->actor(), $org->id, 'white_label', $wl->id, ['domain' => $domain, 'domainOption' => $data['domainOption'], 'brandName' => $wl->brandName], $ctx->ip, $ctx->userAgent);
        $this->notifications->notifyStaff('staff.white_label_request', 'New white-label request', "{$org->name} applied for {$domain} ({$wl->brandName}).", "/admin/white-labels/{$wl->id}");

        return $wl;
    }

    public function cancel(TenantContext $ctx): WhiteLabel
    {
        $ctx->requirePermission('billing:manage');
        $wl = $this->owned($ctx);
        if ($wl->status !== 'PENDING') {
            throw new AppException(ErrorCode::CONFLICT, 'Only a request that is still being reviewed can be cancelled.');
        }
        $wl->forceFill(['status' => 'CANCELLED'])->save();
        $this->audit->log('white_label.cancel', $ctx->actor(), $ctx->organizationId, 'white_label', $wl->id, [], $ctx->ip, $ctx->userAgent);

        return $wl;
    }

    /** Brand details can change any time; the domain cannot (that needs a new request). */
    public function updateBranding(TenantContext $ctx, array $data, ?UploadedFile $logo): WhiteLabel
    {
        $ctx->requirePermission('billing:manage');
        $wl = $this->owned($ctx);
        if (! in_array($wl->status, self::HOLDS_DOMAIN, true)) {
            throw new AppException(ErrorCode::CONFLICT, 'Apply for a white label first.');
        }
        $stored = $logo ? $this->storeLogo($ctx->organizationId, $logo) : null;
        $old = $wl->logoPath;
        $before = $wl->only(['brandName', 'primaryColor', 'supportEmail', 'supportPhone', 'paymentInstructions']);
        $wl->forceFill([
            'brandName' => trim($data['brandName']),
            'primaryColor' => self::color($data['primaryColor'] ?? null),
            'supportEmail' => self::blank($data['supportEmail'] ?? null),
            'supportPhone' => self::blank($data['supportPhone'] ?? null),
            'paymentInstructions' => self::blank($data['paymentInstructions'] ?? null),
        ] + ($stored ? ['logoPath' => $stored['key'], 'logoContentType' => $stored['contentType']] : []))->save();
        if ($stored && $old) {
            $this->storage->delete($old);
        }
        $this->audit->log('white_label.branding_update', $ctx->actor(), $ctx->organizationId, 'white_label', $wl->id, ['before' => $before, 'after' => $wl->only(array_keys($before)), 'logo' => (bool) $stored], $ctx->ip, $ctx->userAgent);

        return $wl;
    }

    public function updatePricing(TenantContext $ctx, string $masking, string $nonMasking): WhiteLabel
    {
        $ctx->requirePermission('billing:manage');
        $wl = $this->owned($ctx);
        if (! in_array($wl->status, self::HOLDS_DOMAIN, true)) {
            throw new AppException(ErrorCode::CONFLICT, 'Apply for a white label first.');
        }
        $this->assertRates($ctx->organizationId, $masking, $nonMasking);
        $before = ['maskingRate' => (string) $wl->customerMaskingRate, 'nonMaskingRate' => (string) $wl->customerNonMaskingRate];
        $wl->forceFill(['customerMaskingRate' => Money::round($masking, 4), 'customerNonMaskingRate' => Money::round($nonMasking, 4)])->save();
        $this->audit->log('white_label.pricing_update', $ctx->actor(), $ctx->organizationId, 'white_label', $wl->id, ['before' => $before, 'after' => ['maskingRate' => (string) $wl->customerMaskingRate, 'nonMaskingRate' => (string) $wl->customerNonMaskingRate]], $ctx->ip, $ctx->userAgent);

        return $wl;
    }

    /** A brand suspended because a monthly fee failed comes back once the fee is paid. */
    public function reactivate(TenantContext $ctx): WhiteLabel
    {
        $ctx->requirePermission('billing:manage');
        $wl = $this->owned($ctx);
        if ($wl->status !== 'SUSPENDED' || $wl->suspendedBy !== 'BILLING') {
            throw new AppException(ErrorCode::CONFLICT, $wl->status === 'SUSPENDED' ? 'Your white label was suspended by our team. Contact support.' : 'Your white label is not suspended.');
        }
        $paid = $this->chargeMonth($wl, $ctx->userId, fromBillingSuspension: true);
        if ($paid === null) {
            throw new AppException(ErrorCode::CONFLICT, 'Your white label is not paused for billing any more.');
        }
        if (! $paid) {
            throw new AppException(ErrorCode::INSUFFICIENT_BALANCE, 'Add at least '.Money::formatBdt((string) $wl->monthlyFee).' to your wallet to reactivate your white label.');
        }
        $this->audit->log('white_label.reactivate', $ctx->actor(), $ctx->organizationId, 'white_label', $wl->id, [], $ctx->ip, $ctx->userAgent);

        return $wl;
    }

    public function customers(TenantContext $ctx, int $page, ?string $q = null): LengthAwarePaginator
    {
        $ctx->requirePermission('billing:read');

        return Organization::query()
            ->where('resellerId', $ctx->organizationId)
            ->when($q, fn ($w, $q) => $w->where('name', 'like', '%'.addcslashes($q, '%_\\').'%'))
            ->with(['wallet:id,organizationId,balance'])
            ->orderByDesc('createdAt')
            ->paginate(20, ['id', 'name', 'status', 'billingEmail', 'createdAt'], 'page', $page);
    }

    /**
     * The reseller's approved sender IDs, which they may share with their customers.
     *
     * @return list<array{id: string, value: string, type: string}>
     */
    public function shareableSenderIds(TenantContext $ctx): array
    {
        $ctx->requirePermission('billing:read');

        return SenderId::query()->where('organizationId', $ctx->organizationId)->where('status', 'APPROVED')
            ->orderBy('type')->orderBy('value')->get(['id', 'value', 'type'])
            ->map(fn (SenderId $s) => ['id' => $s->id, 'value' => $s->value, 'type' => $s->type->value])->values()->all();
    }

    /**
     * Which of the reseller's sender IDs each listed customer currently has (ids of the reseller's rows).
     *
     * @param  list<string>  $customerIds
     * @return array<string, list<string>>
     */
    public function sharedSenderIds(string $resellerId, array $customerIds): array
    {
        if (! $customerIds) {
            return [];
        }
        $own = SenderId::query()->where('organizationId', $resellerId)->pluck('id')->all();

        return SenderId::query()->whereIn('organizationId', $customerIds)->whereIn('sharedFromId', $own ?: ['-'])->where('status', 'APPROVED')
            ->get(['organizationId', 'sharedFromId'])->groupBy('organizationId')
            ->map(fn ($rows) => $rows->pluck('sharedFromId')->values()->all())->all();
    }

    /**
     * Sets exactly which of the reseller's approved sender IDs one of their customers may use
     * (any number, idempotent). Shared IDs appear as approved in the customer's sender list; ones
     * taken away are suspended. A sender ID the customer got approved by itself is never touched.
     *
     * @param  list<string>  $senderIds  ids of the reseller's sender_ids rows
     * @return array{shared: list<string>, removed: list<string>}
     */
    public function shareSenderIds(TenantContext $ctx, string $customerId, array $senderIds): array
    {
        $ctx->requirePermission('billing:manage');
        $ctx->assertActive();
        $customer = Organization::query()->where('resellerId', $ctx->organizationId)->find($customerId, ['id', 'name']);
        if (! $customer) {
            throw new AppException(ErrorCode::NOT_FOUND, 'Customer not found.');
        }
        $senderIds = array_values(array_unique($senderIds));
        $parents = SenderId::query()->where('organizationId', $ctx->organizationId)->where('status', 'APPROVED')->whereIn('id', $senderIds ?: ['-'])->get();
        if ($parents->count() !== count($senderIds)) {
            throw new AppException(ErrorCode::VALIDATION_ERROR, 'You can only share sender IDs that are approved for your own account.', ['field' => 'senderIds']);
        }
        $shared = [];
        $removed = [];
        DB::transaction(function () use ($ctx, $customer, $parents, &$shared, &$removed) {
            $now = now();
            foreach ($parents as $p) {
                $s = SenderId::query()->where('organizationId', $customer->id)->where('value', $p->value)->lockForUpdate()->first();
                if ($s && $s->status->value === 'APPROVED') {
                    continue; // already usable (shared before, or the customer's own approval)
                }
                $hasDefault = SenderId::query()->where('organizationId', $customer->id)->where('status', 'APPROVED')->where('isDefault', true)->exists();
                $data = ['type' => $p->type->value, 'status' => 'APPROVED', 'sharedFromId' => $p->id, 'providerRef' => null, 'rejectionReason' => null,
                    'reviewedById' => $ctx->userId, 'reviewedAt' => $now, 'approvedAt' => $s?->approvedAt ?? $now, 'isDefault' => ! $hasDefault];
                if ($s) {
                    $s->forceFill($data)->save();
                } else {
                    (new SenderId)->forceFill($data + ['organizationId' => $customer->id, 'value' => $p->value, 'purpose' => 'Shared by your provider', 'documents' => []])->save();
                }
                $shared[] = $p->value;
            }
            $own = SenderId::query()->where('organizationId', $ctx->organizationId)->pluck('id')->all();
            $stale = SenderId::query()->where('organizationId', $customer->id)->whereIn('sharedFromId', $own ?: ['-'])
                ->whereNotIn('sharedFromId', $parents->pluck('id')->all() ?: ['-'])->where('status', 'APPROVED')->lockForUpdate()->get();
            foreach ($stale as $s) {
                $s->forceFill(['status' => 'SUSPENDED', 'isDefault' => false, 'rejectionReason' => 'Removed by your provider', 'reviewedById' => $ctx->userId, 'reviewedAt' => $now])->save();
                $removed[] = $s->value;
            }
            // Keep a default when the old one was taken away.
            if ($removed && ! SenderId::query()->where('organizationId', $customer->id)->where('status', 'APPROVED')->where('isDefault', true)->exists()) {
                SenderId::query()->where('organizationId', $customer->id)->where('status', 'APPROVED')->orderBy('value')->limit(1)->update(['isDefault' => true]);
            }
        });
        $this->audit->log('white_label.customer_sender_ids', $ctx->actor(), $ctx->organizationId, 'organization', $customer->id, ['shared' => $shared, 'removed' => $removed, 'after' => $parents->pluck('value')->all()], $ctx->ip, $ctx->userAgent);
        foreach ($shared as $v) {
            $this->notifications->notify($customer->id, 'sender_id.status', "Sender ID {$v} is ready", 'You can now choose it when sending.', '/dashboard/sender-ids');
        }
        foreach ($removed as $v) {
            $this->notifications->notify($customer->id, 'sender_id.status', "Sender ID {$v} was removed", 'It can no longer be used for new messages.', '/dashboard/sender-ids');
        }

        return ['shared' => $shared, 'removed' => $removed];
    }

    /** Resellers collect payment themselves and then add (or take back) balance on their customer's wallet. */
    public function adjustCustomer(TenantContext $ctx, string $customerId, string $direction, string $amount, string $note): array
    {
        $ctx->requirePermission('billing:manage');
        $ctx->assertActive();
        $customer = Organization::query()->where('resellerId', $ctx->organizationId)->find($customerId, ['id', 'name']);
        if (! $customer) {
            throw new AppException(ErrorCode::NOT_FOUND, 'Customer not found.');
        }
        $amount = Money::round($amount, 2);
        $ref = (string) Str::uuid();
        $tx = DB::transaction(function () use ($ctx, $customer, $direction, $amount, $note, $ref) {
            $this->wallet->lock($customer->id);
            $entry = [
                'organizationId' => $customer->id, 'amount' => $amount, 'reason' => 'ADJUSTMENT',
                'description' => mb_substr(($direction === 'CREDIT' ? 'Balance added' : 'Balance deducted').($note !== '' ? ": {$note}" : ''), 0, 500),
                'referenceType' => 'reseller_adjustment', 'referenceId' => $ref, 'createdById' => $ctx->userId,
            ];

            return $direction === 'CREDIT' ? $this->wallet->credit($entry) : $this->wallet->debit($entry);
        });
        $this->audit->log('white_label.customer_balance', $ctx->actor(), $ctx->organizationId, 'organization', $customer->id, ['direction' => $direction, 'amount' => $amount, 'note' => $note], $ctx->ip, $ctx->userAgent);

        return ['balance' => Money::round((string) $tx->balanceAfter, 4), 'amount' => $amount, 'direction' => $direction];
    }

    /** A reseller's customer pays the reseller: our payment methods are neither shown nor accepted. */
    public function isResellerCustomer(string $organizationId): bool
    {
        return (bool) Organization::query()->whereKey($organizationId)->value('resellerId');
    }

    /** Top-ups of a reseller's customer go through the reseller, never through our payment methods. */
    public function assertCanTopUp(string $organizationId): void
    {
        $resellerId = Organization::query()->whereKey($organizationId)->value('resellerId');
        if ($resellerId) {
            $brand = WhiteLabel::query()->where('organizationId', $resellerId)->value('brandName') ?? 'your provider';
            throw new AppException(ErrorCode::FORBIDDEN, "Your balance is managed by {$brand}. Contact them to add balance.");
        }
    }

    /** Sign-ups on a white-label domain become that reseller's customers. */
    public function attachSignup(Organization $org, ?string $host): void
    {
        $wl = $this->liveForHost($host);
        if ($wl && $wl->organizationId !== $org->id) {
            $org->forceFill(['resellerId' => $wl->organizationId])->save();
        }
    }

    // ─── Staff ───

    public function list(?string $status, int $page, ?string $q = null): LengthAwarePaginator
    {
        return WhiteLabel::query()
            ->when($status, fn ($w, $s) => $w->where('status', $s))
            ->when($q, fn ($w, $q) => $w->where(fn ($x) => $x->where('domain', 'like', '%'.addcslashes($q, '%_\\').'%')->orWhere('brandName', 'like', '%'.addcslashes($q, '%_\\').'%')))
            ->with(['organization:id,name'])
            ->orderByRaw("FIELD(status, 'PENDING') DESC")->orderByDesc('updatedAt')
            ->paginate(20, ['*'], 'page', $page);
    }

    public function find(string $id): WhiteLabel
    {
        return WhiteLabel::query()->with(['organization:id,name,status', 'reviewedBy:id,name'])->find($id)
            ?? throw new AppException(ErrorCode::NOT_FOUND, 'White-label request not found.');
    }

    /** Verify and go live: charges setup + domain + first month to the reseller's wallet, all or nothing. */
    public function approve(AdminContext $admin, string $id, ?string $note): WhiteLabel
    {
        $wl = $this->find($id);
        if ($wl->status !== 'PENDING') {
            throw new AppException(ErrorCode::CONFLICT, 'Only a pending request can be approved.');
        }
        $clash = WhiteLabel::query()->where('domain', $wl->domain)->where('id', '!=', $wl->id)->whereIn('status', self::LIVE)->exists();
        if ($clash) {
            throw new AppException(ErrorCode::CONFLICT, 'Another white label already uses this domain.');
        }
        $due = Money::round(Money::add(Money::add((string) $wl->setupFee, (string) $wl->domainFee), (string) $wl->monthlyFee), 2);

        DB::transaction(function () use ($admin, $wl, $note, $due) {
            $locked = WhiteLabel::query()->whereKey($wl->id)->lockForUpdate()->first(['id', 'status']);
            if ($locked?->status !== 'PENDING') {
                throw new AppException(ErrorCode::CONFLICT, 'This request was already decided.');
            }
            if (Money::isPositive($due)) {
                $this->wallet->lock($wl->organizationId);
                try {
                    $this->wallet->debit([
                        'organizationId' => $wl->organizationId, 'amount' => $due, 'reason' => 'WHITELABEL_FEE',
                        'description' => "White label {$wl->domain}: setup".(Money::isPositive((string) $wl->domainFee) ? ', domain' : '').' and first month',
                        'referenceType' => 'white_label_setup', 'referenceId' => $wl->id, 'createdById' => $admin->userId,
                    ]);
                } catch (AppException $e) {
                    if ($e->errorCode === ErrorCode::INSUFFICIENT_BALANCE) {
                        throw new AppException(ErrorCode::INSUFFICIENT_BALANCE, 'The customer\'s wallet does not cover the '.Money::formatBdt($due).' due on approval. Ask them to top up first.');
                    }
                    throw $e;
                }
            }
            $wl->forceFill([
                'status' => 'APPROVED', 'reviewNote' => self::blank($note), 'reviewedById' => $admin->userId, 'reviewedAt' => now(),
                'approvedAt' => now(), 'paidUntil' => now()->addMonthNoOverflow(), 'suspendedBy' => null,
            ])->save();
            $this->audit->log('admin.white_label.approve', $admin->actor(), $wl->organizationId, 'white_label', $wl->id, ['domain' => $wl->domain, 'charged' => $due], $admin->ip, $admin->userAgent);
        });
        $this->notifications->notify($wl->organizationId, 'white_label.status', 'Your white label is live', "{$wl->brandName} is approved on {$wl->domain}. ".Money::formatBdt($due).' was charged to your wallet.', '/dashboard/white-label');

        return $this->find($id);
    }

    public function reject(AdminContext $admin, string $id, string $note): WhiteLabel
    {
        $wl = $this->find($id);
        if ($wl->status !== 'PENDING') {
            throw new AppException(ErrorCode::CONFLICT, 'Only a pending request can be rejected.');
        }
        $wl->forceFill(['status' => 'REJECTED', 'reviewNote' => $note, 'reviewedById' => $admin->userId, 'reviewedAt' => now()])->save();
        $this->audit->log('admin.white_label.reject', $admin->actor(), $wl->organizationId, 'white_label', $wl->id, ['domain' => $wl->domain, 'note' => $note], $admin->ip, $admin->userAgent);
        $this->notifications->notify($wl->organizationId, 'white_label.status', 'White-label request not approved', $note, '/dashboard/white-label');

        return $this->find($id);
    }

    public function suspend(AdminContext $admin, string $id, string $note): WhiteLabel
    {
        $wl = $this->find($id);
        if ($wl->status !== 'APPROVED') {
            throw new AppException(ErrorCode::CONFLICT, 'Only a live white label can be suspended.');
        }
        $wl->forceFill(['status' => 'SUSPENDED', 'suspendedBy' => 'STAFF', 'reviewNote' => $note, 'reviewedById' => $admin->userId, 'reviewedAt' => now()])->save();
        $this->audit->log('admin.white_label.suspend', $admin->actor(), $wl->organizationId, 'white_label', $wl->id, ['note' => $note], $admin->ip, $admin->userAgent);
        $this->notifications->notify($wl->organizationId, 'white_label.status', 'White label suspended', $note, '/dashboard/white-label');

        return $this->find($id);
    }

    /** Staff lift a suspension. No charge here: an unpaid month is billed by the next billing run. */
    public function restore(AdminContext $admin, string $id): WhiteLabel
    {
        $wl = $this->find($id);
        if ($wl->status !== 'SUSPENDED') {
            throw new AppException(ErrorCode::CONFLICT, 'This white label is not suspended.');
        }
        $wl->forceFill(['status' => 'APPROVED', 'suspendedBy' => null])->save();
        $this->audit->log('admin.white_label.restore', $admin->actor(), $wl->organizationId, 'white_label', $wl->id, [], $admin->ip, $admin->userAgent);
        $this->notifications->notify($wl->organizationId, 'white_label.status', 'White label restored', "{$wl->brandName} is live again on {$wl->domain}.", '/dashboard/white-label');

        return $this->find($id);
    }

    // ─── Monthly billing ───

    /** Charge every live white label whose paid period ended. Run daily by the scheduler. */
    public function billDue(): array
    {
        $charged = 0;
        $suspended = 0;
        $due = WhiteLabel::query()->where('status', 'APPROVED')->where('paidUntil', '<=', now())->get();
        foreach ($due as $wl) {
            try {
                $paid = $this->chargeMonth($wl, null);
                if ($paid === null) {
                    continue; // changed since it was read (suspended, cancelled or already paid)
                }
                if ($paid) {
                    $charged++;

                    continue;
                }
                $wl->forceFill(['status' => 'SUSPENDED', 'suspendedBy' => 'BILLING'])->save();
                $suspended++;
                $this->audit->log('white_label.suspend_unpaid', ['type' => 'SYSTEM'], $wl->organizationId, 'white_label', $wl->id, ['monthlyFee' => (string) $wl->monthlyFee]);
                $this->notifications->notify($wl->organizationId, 'white_label.status', 'White label paused: monthly fee unpaid', 'Add '.Money::formatBdt((string) $wl->monthlyFee)." to your wallet and reactivate {$wl->brandName} from the White label page.", '/dashboard/white-label');
            } catch (Throwable $e) {
                Log::error('white-label billing failed', ['whiteLabelId' => $wl->id, 'error' => $e->getMessage()]);
            }
        }

        return ['charged' => $charged, 'suspended' => $suspended];
    }

    /**
     * One month's fee, checked and applied under the row lock: null when the brand is no longer in
     * the expected state (live and due, or paused for billing), false when the wallet cannot cover
     * it. Idempotent per paid period; a paid reactivation puts the brand live in the same step.
     */
    private function chargeMonth(WhiteLabel $wl, ?string $userId, bool $fromBillingSuspension = false): ?bool
    {
        return DB::transaction(function () use ($wl, $userId, $fromBillingSuspension) {
            $row = WhiteLabel::query()->whereKey($wl->id)->lockForUpdate()->firstOrFail();
            $expected = $fromBillingSuspension
                ? $row->status === 'SUSPENDED' && $row->suspendedBy === 'BILLING'
                : $row->status === 'APPROVED' && $row->paidUntil && ! $row->paidUntil->isFuture();
            if (! $expected) {
                return null;
            }
            $from = $row->paidUntil && $row->paidUntil->isFuture() ? $row->paidUntil : now();
            $period = ($row->paidUntil ?? now())->format('Y-m-d');
            if (Money::isPositive((string) $row->monthlyFee)) {
                $this->wallet->lock($row->organizationId);
                try {
                    $this->wallet->debit([
                        'organizationId' => $row->organizationId, 'amount' => (string) $row->monthlyFee, 'reason' => 'WHITELABEL_FEE',
                        'description' => "White label {$row->domain}: monthly fee from {$period}",
                        'referenceType' => 'white_label_month', 'referenceId' => "{$row->id}:{$period}", 'createdById' => $userId,
                    ]);
                } catch (AppException $e) {
                    if ($e->errorCode === ErrorCode::INSUFFICIENT_BALANCE) {
                        return false;
                    }
                    throw $e;
                }
            }
            $row->forceFill(['paidUntil' => $from->copy()->addMonthNoOverflow()]
                + ($fromBillingSuspension ? ['status' => 'APPROVED', 'suspendedBy' => null] : []))->save();
            $wl->setRawAttributes($row->getAttributes(), true);

            return true;
        });
    }

    // ─── Shapes ───

    public static function logoUrl(WhiteLabel $wl): ?string
    {
        return $wl->logoPath ? "/brand-logo/{$wl->id}?v=".($wl->updatedAt?->getTimestamp() ?? 0) : null;
    }

    /** Public brand for a host: only what every visitor of that domain may see. */
    public static function publicShape(WhiteLabel $wl): array
    {
        return [
            'id' => $wl->id, 'brandName' => $wl->brandName, 'domain' => $wl->domain, 'primaryColor' => $wl->primaryColor,
            'logoUrl' => self::logoUrl($wl), 'supportEmail' => $wl->supportEmail, 'supportPhone' => $wl->supportPhone,
        ];
    }

    public static function customerShape(WhiteLabel $wl): array
    {
        return self::publicShape($wl) + [
            'status' => $wl->status, 'domainOption' => $wl->domainOption, 'paymentInstructions' => $wl->paymentInstructions,
            'customerMaskingRate' => Money::round((string) $wl->customerMaskingRate, 4), 'customerNonMaskingRate' => Money::round((string) $wl->customerNonMaskingRate, 4),
            'setupFee' => Money::round((string) $wl->setupFee, 2), 'domainFee' => Money::round((string) $wl->domainFee, 2), 'monthlyFee' => Money::round((string) $wl->monthlyFee, 2),
            'paidUntil' => Dhaka::iso($wl->paidUntil), 'suspendedBy' => $wl->suspendedBy, 'note' => $wl->note, 'reviewNote' => $wl->reviewNote,
            'reviewedAt' => Dhaka::iso($wl->reviewedAt), 'approvedAt' => Dhaka::iso($wl->approvedAt), 'createdAt' => Dhaka::iso($wl->createdAt), 'updatedAt' => Dhaka::iso($wl->updatedAt),
        ];
    }

    public static function adminShape(WhiteLabel $wl): array
    {
        return self::customerShape($wl) + [
            'organization' => $wl->organization ? ['id' => $wl->organization->id, 'name' => $wl->organization->name] : null,
            'reviewedBy' => $wl->reviewedBy?->name,
            'customerCount' => (int) Organization::query()->where('resellerId', $wl->organizationId)->count(),
        ];
    }

    // ─── Helpers ───

    private function owned(TenantContext $ctx): WhiteLabel
    {
        return $this->forOrganization($ctx->organizationId) ?? throw new AppException(ErrorCode::NOT_FOUND, 'You have not applied for a white label yet.');
    }

    private function assertRates(string $organizationId, string $masking, string $nonMasking): void
    {
        $w = $this->wholesale($organizationId);
        if (Money::cmp($masking, $w['maskingRate']) < 0) {
            throw new AppException(ErrorCode::VALIDATION_ERROR, "Your masking price cannot be below your cost of BDT {$w['maskingRate']} per SMS.", ['field' => 'customerMaskingRate']);
        }
        if (Money::cmp($nonMasking, $w['nonMaskingRate']) < 0) {
            throw new AppException(ErrorCode::VALIDATION_ERROR, "Your non-masking price cannot be below your cost of BDT {$w['nonMaskingRate']} per SMS.", ['field' => 'customerNonMaskingRate']);
        }
    }

    /** @return array{key: string, contentType: string} */
    private function storeLogo(string $organizationId, UploadedFile $file): array
    {
        $stored = $this->storage->store($organizationId, $file, 'white-label');
        if (! in_array($stored['contentType'], ['image/png', 'image/jpeg'], true)) {
            $this->storage->delete($stored['key']);
            throw new AppException(ErrorCode::VALIDATION_ERROR, 'Logos must be PNG or JPG images.', ['field' => 'logo']);
        }

        return $stored;
    }

    /** @return array{body: string, contentType: string} */
    public function logo(string $id): array
    {
        $wl = WhiteLabel::query()->whereIn('status', self::HOLDS_DOMAIN)->find($id, ['id', 'logoPath', 'logoContentType']);
        $body = $wl?->logoPath ? $this->storage->get($wl->logoPath) : null;
        if ($body === null) {
            throw new AppException(ErrorCode::NOT_FOUND, 'No logo.');
        }

        return ['body' => $body, 'contentType' => (string) ($wl->logoContentType ?: 'image/png')];
    }

    private static function blank(?string $v): ?string
    {
        $v = $v !== null ? trim($v) : null;

        return $v === '' ? null : $v;
    }

    private static function color(?string $v): ?string
    {
        $v = self::blank($v);

        return $v !== null && preg_match('/^#[0-9a-fA-F]{6}$/', $v) ? strtolower($v) : null;
    }
}
