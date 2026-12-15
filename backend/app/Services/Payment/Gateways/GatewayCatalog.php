<?php

namespace App\Services\Payment\Gateways;

use App\Enums\PaymentMethodType;

/**
 * What every payment method type needs (docs/26). The admin form is drawn from this list, and the
 * same list validates what is saved, so the two cannot drift apart.
 *
 * Manual channels use the receiving-account columns (accountNumber, accountName, ...). Gateways
 * keep non-secret fields in payment_methods.gatewayConfig and secret ones (keys, passwords,
 * private keys) encrypted in payment_methods.credentials; secrets are write-only through the API.
 *
 * Field shape: name, label, input (text | secret | textarea | secretTextarea | select), required,
 * secret, max, pattern (PCRE, optional), patternMessage, hint, placeholder, options (select).
 */
final class GatewayCatalog
{
    private const WALLET_NUMBER = '/^01[3-9]\d{8,9}$/';

    /** @return array<string, array<string, mixed>> keyed by PaymentMethodType value */
    public static function all(): array
    {
        $out = [];
        foreach (PaymentMethodType::cases() as $type) {
            $out[$type->value] = self::for($type);
        }

        return $out;
    }

    /** @return array<string, mixed> */
    public static function for(PaymentMethodType $type): array
    {
        $def = match ($type) {
            PaymentMethodType::BKASH => self::wallet('bKash (personal/merchant number)', 'Customers send money to this bKash number and submit the transaction ID.'),
            PaymentMethodType::NAGAD => self::wallet('Nagad (personal/merchant number)', 'Customers send money to this Nagad number and submit the transaction ID.'),
            PaymentMethodType::ROCKET => self::wallet('Rocket (personal/merchant number)', 'Customers send money to this Rocket number and submit the transaction ID.'),
            PaymentMethodType::BANK => [
                'label' => 'Bank transfer', 'group' => 'manual',
                'description' => 'Customers deposit or transfer to this bank account and submit the reference.',
                'fields' => [
                    self::f('accountNumber', 'Account number', required: true, max: 64, pattern: '/^[A-Za-z0-9 \-\/]+$/'),
                    self::f('accountName', 'Account holder name', required: true, max: 120),
                    self::f('bankName', 'Bank name', required: true, max: 120),
                    self::f('branchName', 'Branch', max: 120),
                    self::f('routingNumber', 'Routing number', max: 40, pattern: '/^[0-9 \-]*$/', patternMessage: 'Digits only.'),
                    self::select('accountType', 'Account type', ['current', 'savings', 'other']),
                ],
            ],
            PaymentMethodType::OTHER => [
                'label' => 'Other (manual)', 'group' => 'manual',
                'description' => 'Any other way customers pay you directly; explain it in the instructions.',
                'fields' => [
                    self::f('accountNumber', 'Account / reference to pay', required: true, max: 64, pattern: '/^[A-Za-z0-9 \-\/]+$/'),
                    self::f('accountName', 'Account holder name', max: 120),
                ],
            ],

            PaymentMethodType::STRIPE => [
                'label' => 'Stripe (cards)', 'group' => 'gateway', 'sandbox' => false,
                'description' => 'International and local cards through Stripe Checkout. Charged in BDT.',
                'docsUrl' => 'https://dashboard.stripe.com/apikeys',
                'fields' => [
                    self::f('publishableKey', 'Publishable key', required: true, max: 255, pattern: '/^pk_(test|live)_[A-Za-z0-9]+$/', patternMessage: 'Starts with pk_test_ or pk_live_.', placeholder: 'pk_live_...'),
                    self::secret('secretKey', 'Secret key', required: true, max: 255, pattern: '/^(sk|rk)_(test|live)_[A-Za-z0-9]+$/', patternMessage: 'Starts with sk_ or rk_ (test or live).', hint: 'A restricted key (rk_) needs write access to Checkout Sessions.'),
                    self::secret('webhookSecret', 'Webhook signing secret', max: 255, pattern: '/^whsec_[A-Za-z0-9]+$/', patternMessage: 'Starts with whsec_.', hint: 'Optional but recommended: credits payments even when the customer closes the tab before returning.'),
                ],
                'setup' => 'Test or live mode follows the keys (sk_test_ = test). In Stripe → Developers → Webhooks, add an endpoint for :webhook with the events checkout.session.completed and checkout.session.async_payment_succeeded, then paste its signing secret here.',
            ],
            PaymentMethodType::SSLCOMMERZ => [
                'label' => 'SSLCommerz', 'group' => 'gateway', 'sandbox' => true,
                'description' => 'Cards, mobile banking and internet banking through SSLCommerz hosted checkout.',
                'docsUrl' => 'https://developer.sslcommerz.com/doc/v4/',
                'fields' => [
                    self::f('storeId', 'Store ID', required: true, max: 100, pattern: '/^[A-Za-z0-9_\-]+$/'),
                    self::secret('storePassword', 'Store password', required: true, max: 255),
                ],
                'setup' => 'The IPN and return URLs are sent with every payment; nothing to set in the SSLCommerz panel.',
            ],
            PaymentMethodType::EPS => [
                'label' => 'EPS (Easy Payment System)', 'group' => 'gateway', 'sandbox' => true,
                'description' => 'Cards, mobile banking and internet banking through EPS.',
                'docsUrl' => 'https://eps.com.bd',
                'fields' => [
                    self::f('merchantId', 'Merchant ID', required: true, max: 100),
                    self::f('storeId', 'Store ID', required: true, max: 100),
                    self::f('username', 'Username', required: true, max: 150),
                    self::secret('password', 'Password', required: true, max: 255),
                    self::secret('hashKey', 'Hash key', required: true, max: 500, hint: 'Used to sign every request (HMAC-SHA512).'),
                ],
                'setup' => 'All five values come from EPS with your merchant account. Return URLs are sent with every payment.',
            ],
            PaymentMethodType::BKASH_PGW => [
                'label' => 'bKash Payment Gateway (tokenized checkout)', 'group' => 'gateway', 'sandbox' => true,
                'description' => 'Customers pay with their bKash account on the bKash checkout page; credited automatically.',
                'docsUrl' => 'https://developer.bka.sh/docs/tokenized-checkout-process-overview',
                'fields' => [
                    self::f('username', 'Username', required: true, max: 150),
                    self::secret('password', 'Password', required: true, max: 255),
                    self::f('appKey', 'App key', required: true, max: 255),
                    self::secret('appSecret', 'App secret', required: true, max: 255),
                ],
                'setup' => 'Credentials come from bKash with your PGW merchant account (tokenized checkout). The callback URL is sent with every payment.',
            ],
            PaymentMethodType::NAGAD_PGW => [
                'label' => 'Nagad Payment Gateway', 'group' => 'gateway', 'sandbox' => true,
                'description' => 'Customers pay with their Nagad account on the Nagad checkout page; credited automatically.',
                'docsUrl' => 'https://nagad.com.bd',
                'fields' => [
                    self::f('merchantId', 'Merchant ID', required: true, max: 64, pattern: '/^\d+$/', patternMessage: 'Digits only.'),
                    self::f('merchantNumber', 'Merchant number', required: true, max: 20, pattern: self::WALLET_NUMBER, patternMessage: 'The 11-digit merchant wallet number.'),
                    self::f('pgPublicKey', 'Nagad PG public key', required: true, max: 4000, input: 'textarea', hint: 'PEM or the bare base64 key Nagad gave you.'),
                    self::secret('merchantPrivateKey', 'Merchant private key', required: true, max: 6000, input: 'secretTextarea', hint: 'PEM or bare base64 (PKCS#8). Stored encrypted.'),
                ],
                'setup' => 'Nagad must whitelist this server\'s IP (:ip) and the callback domain. The callback URL is sent with every payment.',
            ],
            PaymentMethodType::AAMARPAY => [
                'label' => 'aamarPay', 'group' => 'gateway', 'sandbox' => true,
                'description' => 'Cards, mobile banking and internet banking through aamarPay.',
                'docsUrl' => 'https://aamarpay.readme.io',
                'fields' => [
                    self::f('storeId', 'Store ID', required: true, max: 100, pattern: '/^[A-Za-z0-9_\-]+$/'),
                    self::secret('signatureKey', 'Signature key', required: true, max: 255),
                ],
                'setup' => 'Return URLs are sent with every payment; nothing to set in the aamarPay panel.',
            ],
            PaymentMethodType::SHURJOPAY => [
                'label' => 'ShurjoPay', 'group' => 'gateway', 'sandbox' => true,
                'description' => 'Cards, mobile banking and internet banking through ShurjoPay.',
                'docsUrl' => 'https://shurjopay.com.bd/developers',
                'fields' => [
                    self::f('username', 'Username', required: true, max: 150),
                    self::secret('password', 'Password', required: true, max: 255),
                    self::f('orderPrefix', 'Order prefix', required: true, max: 10, pattern: '/^[A-Za-z]{2,10}$/', patternMessage: '2–10 letters, as given by ShurjoPay.', placeholder: 'SFB'),
                ],
                'setup' => 'Return and cancel URLs are sent with every payment.',
            ],
        };

        return $def + ['type' => $type->value, 'gatewayKey' => $type->gatewayKey(), 'sandbox' => false, 'setup' => null, 'docsUrl' => null];
    }

    /** @return list<array<string, mixed>> */
    public static function fields(PaymentMethodType $type): array
    {
        return self::for($type)['fields'];
    }

    /** @return array<string, mixed> */
    private static function wallet(string $label, string $description): array
    {
        return [
            'label' => $label, 'group' => 'manual', 'description' => $description,
            'fields' => [
                self::f('accountNumber', 'Receiving number', required: true, max: 20, pattern: self::WALLET_NUMBER, patternMessage: 'Enter the 11-digit wallet number (Rocket: 11 or 12 digits).', placeholder: '01XXXXXXXXX'),
                self::select('accountType', 'Account type', ['personal', 'merchant', 'agent']),
                self::f('accountName', 'Account holder name', max: 120),
            ],
        ];
    }

    /** @return array<string, mixed> */
    private static function f(string $name, string $label, bool $required = false, int $max = 255, ?string $pattern = null, ?string $patternMessage = null, ?string $hint = null, ?string $placeholder = null, string $input = 'text'): array
    {
        return ['name' => $name, 'label' => $label, 'input' => $input, 'required' => $required, 'secret' => in_array($input, ['secret', 'secretTextarea'], true), 'max' => $max,
            'pattern' => $pattern, 'patternMessage' => $patternMessage, 'hint' => $hint, 'placeholder' => $placeholder, 'options' => null];
    }

    /** @return array<string, mixed> */
    private static function secret(string $name, string $label, bool $required = false, int $max = 255, ?string $pattern = null, ?string $patternMessage = null, ?string $hint = null, string $input = 'secret'): array
    {
        return self::f($name, $label, $required, $max, $pattern, $patternMessage, $hint, null, $input);
    }

    /** @param list<string> $options @return array<string, mixed> */
    private static function select(string $name, string $label, array $options): array
    {
        return ['input' => 'select', 'options' => $options] + self::f($name, $label);
    }

    /** Public, browser-facing form of the catalog (PCRE patterns become JS-compatible strings). */
    public static function forClient(string $webhookBase, string $serverIp): array
    {
        $out = [];
        foreach (self::all() as $key => $def) {
            $def['fields'] = array_map(function (array $f) {
                $f['pattern'] = $f['pattern'] ? substr($f['pattern'], 1, -1) : null;

                return $f;
            }, $def['fields']);
            if ($def['setup']) {
                $def['setup'] = strtr($def['setup'], [':webhook' => $webhookBase.'/api/v1/webhooks/payments/'.$def['gatewayKey'], ':ip' => $serverIp]);
            }
            $out[] = $def;
        }

        return $out;
    }
}
