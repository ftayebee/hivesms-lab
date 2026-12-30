<?php

namespace App\Services\Payment;

use App\Models\PaymentMethod;
use App\Services\Payment\Gateways\GatewayFactory;
use App\Services\Payment\Providers\ManualPaymentProvider;
use App\Services\Payment\Providers\MockPaymentProvider;
use App\Services\Payment\Providers\SslCommerzProvider;
use App\Services\Platform\SettingsService;

/** Enabled + configured payment providers (port of services/payments/index.ts). */
class PaymentProviderManager
{
    public const KEYS = ['mock', 'manual', 'sslcommerz'];

    public function __construct(private readonly SettingsService $settings) {}

    public static function mockAllowed(): bool
    {
        return ! app()->isProduction() || (bool) config('smsflow.features.allow_mock_payments');
    }

    /** Prefix of checkout keys that name a gateway payment method ("gw:<payment_methods.id>"). */
    public const GATEWAY_PREFIX = 'gw:';

    /** Active gateway payment method behind a "gw:<id>" key, or null. */
    public function gatewayMethod(string $key): ?PaymentMethod
    {
        if (! str_starts_with($key, self::GATEWAY_PREFIX)) {
            return null;
        }
        $m = PaymentMethod::query()->whereKey(substr($key, strlen(self::GATEWAY_PREFIX)))->where('active', true)->first();

        return $m && $m->isGateway() ? $m : null;
    }

    public function provider(string $key): ?PaymentProviderInterface
    {
        if (str_starts_with($key, self::GATEWAY_PREFIX)) {
            $m = $this->gatewayMethod($key);

            return $m ? GatewayFactory::make($m) : null;
        }
        $s = $this->settings->paymentSettings();
        if (! in_array($key, $s['enabled'], true)) {
            return null;
        }

        return match ($key) {
            'mock' => self::mockAllowed() ? new MockPaymentProvider : null,
            'manual' => new ManualPaymentProvider($s['manualInstructions']),
            'sslcommerz' => (function () use ($s) {
                $password = $this->settings->secret('payments.sslcommerz.storePassword', (string) config('smsflow.payments.sslcommerz_store_password'));

                return $s['sslcommerz']['storeId'] !== '' && $password !== '' ? new SslCommerzProvider($s['sslcommerz']['storeId'], $password, $s['sslcommerz']['live']) : null;
            })(),
            default => null,
        };
    }

    /**
     * Settings-based providers (mock/manual/legacy SSLCommerz) followed by the active gateway
     * payment methods in admin order.
     *
     * @return list<array{key: string, name: string, description: string, verified: bool, type?: string, sandbox?: bool}>
     */
    public function available(): array
    {
        $out = [];
        foreach ($this->settings->paymentSettings()['enabled'] as $key) {
            if ($p = $this->provider($key)) {
                $out[] = ['key' => $p->key(), 'name' => $p->displayName(), 'description' => $p->description(), 'verified' => $p->verified()];
            }
        }
        $methods = PaymentMethod::query()->where('active', true)->orderBy('sortOrder')->orderBy('createdAt')->get()->filter(fn (PaymentMethod $m) => $m->isGateway());
        foreach ($methods as $m) {
            $p = GatewayFactory::make($m);
            $out[] = ['key' => self::GATEWAY_PREFIX.$m->id, 'name' => $m->displayName, 'description' => $p->description(), 'verified' => $p->verified(),
                'type' => $m->type->value, 'sandbox' => $m->sandbox];
        }

        return $out;
    }
}
