<?php

namespace App\Services\Payment\Gateways;

use App\Enums\PaymentMethodType;
use App\Models\PaymentMethod;

/** Builds the adapter for a gateway payment method (null for manual receiving accounts). */
final class GatewayFactory
{
    public static function make(PaymentMethod $m): ?AbstractGateway
    {
        return match ($m->type) {
            PaymentMethodType::STRIPE => new StripeGateway($m),
            PaymentMethodType::SSLCOMMERZ => new SslCommerzGateway($m),
            PaymentMethodType::EPS => new EpsGateway($m),
            PaymentMethodType::BKASH_PGW => new BkashGateway($m),
            PaymentMethodType::NAGAD_PGW => new NagadGateway($m),
            PaymentMethodType::AAMARPAY => new AamarPayGateway($m),
            PaymentMethodType::SHURJOPAY => new ShurjoPayGateway($m),
            default => null,
        };
    }
}
