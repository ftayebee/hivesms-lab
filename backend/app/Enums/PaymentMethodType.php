<?php

namespace App\Enums;

/**
 * payment_methods.type: manual receiving channels (customer pays, staff verifies) and online
 * payment gateways (hosted checkout, credited after the gateway confirms). Docs/22 and docs/26.
 */
enum PaymentMethodType: string
{
    case BKASH = 'BKASH';
    case NAGAD = 'NAGAD';
    case ROCKET = 'ROCKET';
    case BANK = 'BANK';
    case OTHER = 'OTHER';

    case STRIPE = 'STRIPE';
    case SSLCOMMERZ = 'SSLCOMMERZ';
    case EPS = 'EPS';
    case BKASH_PGW = 'BKASH_PGW';
    case NAGAD_PGW = 'NAGAD_PGW';
    case AAMARPAY = 'AAMARPAY';
    case SHURJOPAY = 'SHURJOPAY';

    public function isGateway(): bool
    {
        return $this->gatewayKey() !== null;
    }

    /** Provider key used in payments.provider and the callback URLs; null for manual channels. */
    public function gatewayKey(): ?string
    {
        return match ($this) {
            self::STRIPE => 'stripe',
            self::SSLCOMMERZ => 'sslcommerz',
            self::EPS => 'eps',
            self::BKASH_PGW => 'bkash',
            self::NAGAD_PGW => 'nagad',
            self::AAMARPAY => 'aamarpay',
            self::SHURJOPAY => 'shurjopay',
            default => null,
        };
    }

    /** @return list<string> */
    public static function values(): array
    {
        return array_map(fn (self $t) => $t->value, self::cases());
    }
}
