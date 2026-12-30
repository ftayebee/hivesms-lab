<?php

namespace App\Services\Payment;

use App\Auth\AdminContext;
use App\Enums\PaymentMethodType;
use App\Exceptions\AppException;
use App\Models\PaymentMethod;
use App\Services\Admin\PrivilegedActionGuard;
use App\Services\Payment\Gateways\GatewayCatalog;
use App\Services\Platform\AuditLogger;
use App\Services\SenderId\DocumentStorage;
use App\Support\Dhaka;
use App\Support\ErrorCode;
use App\Support\Money;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;

/**
 * Manual payment receiving accounts (bKash, Nagad, Rocket, bank, other) shown on the customer
 * wallet (docs/22). Only SUPER_ADMIN (admin:settings:manage) changes them, with password
 * re-confirmation: a changed account number redirects customers' money, so a stolen session alone
 * must not be enough. Every change is audited with before/after values.
 */
class PaymentMethodService
{
    private const AUDITED = ['type', 'displayName', 'accountNumber', 'accountName', 'accountType', 'bankName', 'branchName', 'routingNumber',
        'gatewayConfig', 'sandbox', 'instructions', 'minAmount', 'maxAmount', 'requireProof', 'requireSenderNumber', 'active', 'sortOrder', 'qrImage'];

    public function __construct(
        private readonly DocumentStorage $storage,
        private readonly AuditLogger $audit,
        private readonly PrivilegedActionGuard $guard,
    ) {}

    /** @return Collection<int, PaymentMethod> */
    public function all(): Collection
    {
        return PaymentMethod::query()->orderBy('sortOrder')->orderBy('createdAt')->get();
    }

    /** @return Collection<int, PaymentMethod> active methods, customer-facing order */
    public function active(): Collection
    {
        return PaymentMethod::query()->where('active', true)->orderBy('sortOrder')->orderBy('createdAt')->get();
    }

    /** @return Collection<int, PaymentMethod> active manual receiving accounts (the "Pay manually" card) */
    public function activeManual(): Collection
    {
        return $this->active()->filter(fn (PaymentMethod $m) => ! $m->isGateway())->values();
    }

    /** @return Collection<int, PaymentMethod> active online gateways (the top-up checkout) */
    public function activeGateways(): Collection
    {
        return $this->active()->filter(fn (PaymentMethod $m) => $m->isGateway())->values();
    }

    /** A manual receiving account (gateways cannot take manual transfer requests). */
    public function findManual(string $id, bool $activeOnly = false): PaymentMethod
    {
        $m = $this->find($id, $activeOnly);
        if ($m->isGateway()) {
            throw new AppException(ErrorCode::NOT_FOUND, 'Payment method not found.');
        }

        return $m;
    }

    public function find(string $id, bool $activeOnly = false): PaymentMethod
    {
        return PaymentMethod::query()->whereKey($id)->when($activeOnly, fn ($q) => $q->where('active', true))->first()
            ?? throw new AppException(ErrorCode::NOT_FOUND, 'Payment method not found.');
    }

    private function snapshot(?PaymentMethod $m): ?array
    {
        if (! $m) {
            return null;
        }
        $out = [];
        foreach (self::AUDITED as $k) {
            $v = $m->getAttribute($k);
            $out[$k] = $v instanceof \BackedEnum ? $v->value : $v;
        }

        return $out;
    }

    /**
     * Creates or updates a method. Manual channels keep their receiving details in the account
     * columns; gateways keep non-secret settings in gatewayConfig and secrets encrypted in
     * credentials. A blank secret on update keeps the stored one (secrets are never sent back).
     *
     * @param  array<string, mixed>  $input  validated by AdminManualPaymentController::methodInput
     */
    public function save(AdminContext $admin, array $input, ?string $id, ?string $password): PaymentMethod
    {
        $this->guard->confirm($admin, $password);
        $type = PaymentMethodType::from((string) $input['type']);
        $m = $id ? $this->find($id) : new PaymentMethod;
        if ($id && $m->type !== $type && ($m->isGateway() || $type->isGateway())) {
            throw new AppException(ErrorCode::VALIDATION_ERROR, 'A gateway cannot change its type. Add a new payment method instead.', ['field' => 'type']);
        }
        $this->assertLimits($input);
        $before = $this->snapshot($id ? $m : null);
        $values = $this->validatedFields($type, $input, $id ? $m->secrets() : []);
        $data = [
            'type' => $type->value,
            'displayName' => trim((string) $input['displayName']),
            'instructions' => self::nullIfBlank($input['instructions'] ?? null),
            'minAmount' => self::nullIfBlank($input['minAmount'] ?? null),
            'maxAmount' => self::nullIfBlank($input['maxAmount'] ?? null),
            'active' => (bool) ($input['active'] ?? true),
            'updatedById' => $admin->userId,
        ];
        foreach (self::ACCOUNT_COLUMNS as $col) {
            $data[$col] = $type->isGateway() ? null : ($values['plain'][$col] ?? null);
        }
        $secretsChanged = [];
        if ($type->isGateway()) {
            $data += ['requireProof' => false, 'requireSenderNumber' => false, 'gatewayConfig' => $values['plain'], 'sandbox' => $values['sandbox'] ?? (bool) ($input['sandbox'] ?? true)];
            $old = $id ? $m->secrets() : [];
            $secretsChanged = array_values(array_keys(array_filter($values['secrets'], fn ($v, $k) => ($old[$k] ?? null) !== $v, ARRAY_FILTER_USE_BOTH)));
            $m->setSecrets($values['secrets']);
        } else {
            $data += ['requireProof' => (bool) ($input['requireProof'] ?? false), 'requireSenderNumber' => (bool) ($input['requireSenderNumber'] ?? true),
                'gatewayConfig' => null, 'sandbox' => true];
            $m->setSecrets([]);
        }
        if (! $id) {
            $data['createdById'] = $admin->userId;
            $data['sortOrder'] = (int) ($input['sortOrder'] ?? ((int) PaymentMethod::query()->max('sortOrder') + 1));
        } elseif (isset($input['sortOrder'])) {
            $data['sortOrder'] = (int) $input['sortOrder'];
        }
        $m->forceFill($data)->save();
        $this->audit->log($id ? 'payment_method.update' : 'payment_method.create', $admin->actor(), null, 'payment_method', $m->id,
            ['before' => $before, 'after' => $this->snapshot($m->refresh()), 'secretsChanged' => $secretsChanged], $admin->ip, $admin->userAgent);

        return $m;
    }

    private const ACCOUNT_COLUMNS = ['accountNumber', 'accountName', 'accountType', 'bankName', 'branchName', 'routingNumber'];

    private function assertLimits(array $i): void
    {
        $min = self::nullIfBlank($i['minAmount'] ?? null);
        $max = self::nullIfBlank($i['maxAmount'] ?? null);
        if ($min !== null && $max !== null && Money::cmp($max, $min) < 0) {
            throw new AppException(ErrorCode::VALIDATION_ERROR, 'The maximum must be at least the minimum.', ['field' => 'maxAmount']);
        }
    }

    /**
     * Checks the type's fields from GatewayCatalog. Manual fields come as top-level keys (the
     * account columns); gateway fields come in `config`, and their errors name `config.<field>`.
     *
     * @param  array<string, string>  $storedSecrets
     * @return array{plain: array<string, string|null>, secrets: array<string, string>, sandbox?: bool}
     */
    private function validatedFields(PaymentMethodType $type, array $input, array $storedSecrets): array
    {
        $gateway = $type->isGateway();
        $source = $gateway ? (array) ($input['config'] ?? []) : $input;
        $plain = [];
        $secrets = [];
        foreach (GatewayCatalog::fields($type) as $f) {
            $name = $f['name'];
            $field = $gateway ? "config.{$name}" : $name;
            $value = self::nullIfBlank(is_scalar($source[$name] ?? null) ? (string) $source[$name] : null);
            if ($value === null && $f['secret'] && isset($storedSecrets[$name])) {
                $secrets[$name] = $storedSecrets[$name]; // blank = keep the stored secret

                continue;
            }
            if ($value === null) {
                if ($f['required']) {
                    throw new AppException(ErrorCode::VALIDATION_ERROR, "{$f['label']} is required.", ['field' => $field]);
                }
                $plain[$name] = null;

                continue;
            }
            if (mb_strlen($value) > $f['max']) {
                throw new AppException(ErrorCode::VALIDATION_ERROR, "{$f['label']} is too long (at most {$f['max']} characters).", ['field' => $field]);
            }
            $checked = in_array($f['input'], ['textarea', 'secretTextarea'], true) ? $value : (preg_replace('/[\s-]/', '', $value) ?? $value);
            if ($f['pattern'] && ! preg_match($f['pattern'], $name === 'accountNumber' || $name === 'merchantNumber' ? $checked : $value)) {
                throw new AppException(ErrorCode::VALIDATION_ERROR, $f['patternMessage'] ?? "{$f['label']} is not in the expected format.", ['field' => $field]);
            }
            if ($f['input'] === 'select' && ! in_array($value, $f['options'], true)) {
                throw new AppException(ErrorCode::VALIDATION_ERROR, "Choose a valid {$f['label']}.", ['field' => $field]);
            }
            if ($f['secret']) {
                $secrets[$name] = $value;
            } else {
                $plain[$name] = $value;
            }
        }
        $out = ['plain' => $plain, 'secrets' => $secrets];
        if ($type === PaymentMethodType::STRIPE) {
            // Test or live follows the keys; mixing them would fail every checkout.
            $pkTest = str_starts_with((string) $plain['publishableKey'], 'pk_test_');
            $skTest = (bool) preg_match('/^(sk|rk)_test_/', $secrets['secretKey'] ?? '');
            if ($pkTest !== $skTest) {
                throw new AppException(ErrorCode::VALIDATION_ERROR, 'The publishable and secret keys must both be test keys or both be live keys.', ['field' => 'config.secretKey']);
            }
            $out['sandbox'] = $skTest;
        } elseif (! GatewayCatalog::for($type)['sandbox']) {
            $out['sandbox'] = false;
        }

        return $out;
    }

    private static function nullIfBlank(mixed $v): ?string
    {
        return $v === null || trim((string) $v) === '' ? null : trim((string) $v);
    }

    /** Soft-deletes (history of requests keeps pointing at it). */
    public function delete(AdminContext $admin, string $id, ?string $password): void
    {
        $this->guard->confirm($admin, $password);
        $m = $this->find($id);
        $before = $this->snapshot($m);
        $m->forceFill(['active' => false, 'updatedById' => $admin->userId])->save();
        $m->delete();
        $this->audit->log('payment_method.delete', $admin->actor(), null, 'payment_method', $id, ['before' => $before, 'after' => null], $admin->ip, $admin->userAgent);
    }

    /** @param list<string> $ids full new order */
    public function reorder(AdminContext $admin, array $ids): void
    {
        $known = PaymentMethod::query()->pluck('sortOrder', 'id')->all();
        if (array_diff($ids, array_keys($known)) || count(array_unique($ids)) !== count($ids)) {
            throw new AppException(ErrorCode::VALIDATION_ERROR, 'Unknown payment method in the new order.', ['field' => 'ids']);
        }
        DB::transaction(function () use ($ids) {
            foreach (array_values($ids) as $pos => $id) {
                PaymentMethod::query()->whereKey($id)->update(['sortOrder' => $pos + 1]);
            }
        });
        $this->audit->log('payment_method.reorder', $admin->actor(), null, 'payment_method', null, ['before' => $known, 'after' => array_flip(array_map(fn ($i) => $i, array_values($ids)))], $admin->ip, $admin->userAgent);
    }

    public function uploadQr(AdminContext $admin, string $id, UploadedFile $file, ?string $password): PaymentMethod
    {
        $this->guard->confirm($admin, $password);
        $m = $this->findManual($id);
        $stored = $this->storage->store('platform', $file, 'payment-methods');
        if (! in_array($stored['contentType'], ['image/png', 'image/jpeg'], true)) {
            $this->storage->delete($stored['key']);
            throw new AppException(ErrorCode::VALIDATION_ERROR, 'QR codes must be PNG or JPG images.', ['field' => 'file']);
        }
        $before = $this->snapshot($m);
        $old = $m->qrImage['key'] ?? null;
        $m->forceFill(['qrImage' => $stored, 'updatedById' => $admin->userId])->save();
        if ($old) {
            $this->storage->delete($old);
        }
        $this->audit->log('payment_method.qr_update', $admin->actor(), null, 'payment_method', $id, ['before' => $before['qrImage'] ? ['name' => $before['qrImage']['name'] ?? null] : null, 'after' => ['name' => $stored['name'], 'size' => $stored['size']]], $admin->ip, $admin->userAgent);

        return $m;
    }

    /** @return array{body: string, contentType: string, name: string} */
    public function qr(string $id, bool $activeOnly): array
    {
        $m = $this->findManual($id, $activeOnly);
        $key = $m->qrImage['key'] ?? null;
        $body = $key ? $this->storage->get($key) : null;
        if ($body === null) {
            throw new AppException(ErrorCode::NOT_FOUND, 'No QR code for this payment method.');
        }

        return ['body' => $body, 'contentType' => (string) ($m->qrImage['contentType'] ?? 'image/png'), 'name' => (string) ($m->qrImage['name'] ?? 'qr.png')];
    }

    /** Customer-facing shape: receiving details only (no audit fields, no storage keys). */
    public static function publicShape(PaymentMethod $m): array
    {
        return [
            'id' => $m->id, 'type' => $m->type->value, 'displayName' => $m->displayName, 'accountNumber' => $m->accountNumber,
            'accountName' => $m->accountName, 'accountType' => $m->accountType, 'bankName' => $m->bankName, 'branchName' => $m->branchName,
            'routingNumber' => $m->routingNumber, 'instructions' => $m->instructions,
            'minAmount' => $m->minAmount !== null ? Money::round((string) $m->minAmount, 2) : null,
            'maxAmount' => $m->maxAmount !== null ? Money::round((string) $m->maxAmount, 2) : null,
            'requireProof' => $m->requireProof, 'requireSenderNumber' => $m->requireSenderNumber, 'hasQr' => ! empty($m->qrImage['key']),
        ];
    }

    /** Staff shape: adds gateway settings and which secrets are stored (never their values). */
    public static function adminShape(PaymentMethod $m): array
    {
        $secrets = $m->secrets();
        $secretsSet = [];
        foreach (GatewayCatalog::fields($m->type) as $f) {
            if ($f['secret']) {
                $secretsSet[$f['name']] = isset($secrets[$f['name']]);
            }
        }

        return self::publicShape($m) + ['kind' => $m->isGateway() ? 'gateway' : 'manual', 'gatewayKey' => $m->type->gatewayKey(),
            'config' => $m->isGateway() ? (object) ($m->gatewayConfig ?? []) : null, 'secretsSet' => (object) $secretsSet, 'sandbox' => $m->isGateway() ? $m->sandbox : null,
            'active' => $m->active, 'sortOrder' => $m->sortOrder, 'qrName' => $m->qrImage['name'] ?? null,
            'updatedAt' => Dhaka::iso($m->updatedAt), 'createdAt' => Dhaka::iso($m->createdAt)];
    }
}
