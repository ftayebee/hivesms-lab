<?php

namespace App\Services\Payment\Gateways;

use Illuminate\Support\Facades\Http;

/**
 * ShurjoPay v2 (get_token → secret-pay → verification). The browser returns with order_id =
 * ShurjoPay's sp_order_id; success is only accepted when verification for OUR stored sp_order_id
 * returns sp_code 1000.
 */
class ShurjoPayGateway extends AbstractGateway
{
    private function base(): string
    {
        return $this->sandbox ? 'https://sandbox.shurjopayment.com' : 'https://engine.shurjopayment.com';
    }

    /** @return array<string, mixed> token, store_id, execute_url */
    private function token(): array
    {
        $r = (array) Http::acceptJson()->timeout(20)->post($this->base().'/api/get_token', ['username' => $this->setting('username'), 'password' => $this->setting('password')])->json();
        if (empty($r['token'])) {
            $this->fail('token', $r);
        }

        return $r;
    }

    public function createCheckout(array $req): array
    {
        $t = $this->token();
        $prefix = $this->setting('orderPrefix');
        $c = $req['customer'];
        $r = (array) Http::withToken((string) $t['token'])->acceptJson()->timeout(30)->post((string) ($t['execute_url'] ?? $this->base().'/api/secret-pay'), [
            'prefix' => $prefix, 'token' => $t['token'], 'store_id' => $t['store_id'] ?? null,
            'return_url' => $req['successUrl'], 'cancel_url' => $req['cancelUrl'],
            'amount' => self::amount($req['total']), 'order_id' => $prefix.substr(self::orderRef(), 2), 'currency' => 'BDT',
            'customer_name' => $c['name'], 'customer_email' => $c['email'], 'customer_phone' => $c['phone'] ?: '01000000000',
            'customer_address' => 'Dhaka', 'customer_city' => 'Dhaka', 'customer_post_code' => '1200', 'client_ip' => $req['clientIp'] ?? '127.0.0.1',
            'value1' => $req['paymentId'],
        ])->json();
        if (empty($r['checkout_url']) || empty($r['sp_order_id'])) {
            $this->fail('secret-pay', $r);
        }

        return ['type' => 'redirect', 'url' => (string) $r['checkout_url'], 'providerRef' => (string) $r['sp_order_id']];
    }

    public function handleCallback(array $query, array $form, array $context = []): ?array
    {
        $paymentId = self::paymentId($context, $query);
        if ($b = self::browserOutcome($query, $paymentId)) {
            return $b;
        }
        $ref = self::gatewayRef($context);
        if ($ref === null || (($query['order_id'] ?? $ref) !== $ref)) {
            return ['paymentId' => $paymentId, 'outcome' => 'failed', 'reason' => 'Unknown ShurjoPay order'];
        }
        $t = $this->token();
        $list = (array) Http::withToken((string) $t['token'])->acceptJson()->timeout(20)->post($this->base().'/api/verification', ['order_id' => $ref])->json();
        $r = (array) ($list[0] ?? $list);
        $ok = (string) ($r['sp_code'] ?? '') === '1000' && (string) ($r['order_id'] ?? $ref) === $ref && ($r['currency'] ?? 'BDT') === 'BDT' && is_numeric($r['amount'] ?? null);

        return [
            'paymentId' => $paymentId, 'outcome' => $ok ? 'succeeded' : 'failed',
            'providerRef' => (string) ($r['bank_trx_id'] ?? $ref),
            'confirmedAmount' => $ok ? self::confirmed($r['amount']) : null,
            'reason' => $ok ? null : 'ShurjoPay '.($r['sp_message'] ?? ('code '.($r['sp_code'] ?? 'unknown'))),
            'raw' => ['order_id' => $ref, 'sp_code' => $r['sp_code'] ?? null, 'amount' => $r['amount'] ?? null],
        ];
    }
}
