<?php

namespace App\Services\Payment\Gateways;

use Illuminate\Support\Facades\Http;

/**
 * aamarPay JSON checkout (jsonpost.php). aamarPay POSTs the result to our success/fail/cancel URL;
 * success is only accepted after the transaction-check API reports Successful for OUR stored
 * tran_id.
 */
class AamarPayGateway extends AbstractGateway
{
    private function base(): string
    {
        return $this->sandbox ? 'https://sandbox.aamarpay.com' : 'https://secure.aamarpay.com';
    }

    public function createCheckout(array $req): array
    {
        $ref = self::orderRef();
        $c = $req['customer'];
        $res = Http::acceptJson()->timeout(20)->post($this->base().'/jsonpost.php', [
            'store_id' => $this->setting('storeId'), 'signature_key' => $this->setting('signatureKey'), 'tran_id' => $ref,
            'success_url' => $req['successUrl'], 'fail_url' => $req['failUrl'], 'cancel_url' => $req['cancelUrl'],
            'amount' => self::amount($req['total']), 'currency' => 'BDT', 'desc' => $req['description'],
            'cus_name' => $c['name'], 'cus_email' => $c['email'], 'cus_phone' => $c['phone'] ?: '01000000000',
            'cus_add1' => 'Dhaka', 'cus_city' => 'Dhaka', 'cus_country' => 'Bangladesh', 'opt_a' => $req['paymentId'], 'type' => 'json',
        ]);
        $r = (array) $res->json();
        if (! in_array($r['result'] ?? null, ['true', true], true) || empty($r['payment_url'])) {
            $this->fail('checkout', $r);
        }

        return ['type' => 'redirect', 'url' => (string) $r['payment_url'], 'providerRef' => $ref];
    }

    public function handleCallback(array $query, array $form, array $context = []): ?array
    {
        $paymentId = self::paymentId($context, $query);
        if ($b = self::browserOutcome($query, $paymentId)) {
            return $b;
        }
        $ref = self::gatewayRef($context);
        if ($ref === null) {
            return ['paymentId' => $paymentId, 'outcome' => 'failed', 'reason' => 'Payment has no aamarPay transaction'];
        }
        $r = (array) Http::acceptJson()->timeout(20)->get($this->base().'/api/v1/trxcheck/request.php', [
            'request_id' => $ref, 'store_id' => $this->setting('storeId'), 'signature_key' => $this->setting('signatureKey'), 'type' => 'json',
        ])->json();
        $ok = ($r['pay_status'] ?? null) === 'Successful' && (string) ($r['mer_txnid'] ?? '') === $ref
            && in_array($r['currency'] ?? 'BDT', ['BDT', null], true) && is_numeric($r['amount'] ?? null);

        return [
            'paymentId' => $paymentId, 'outcome' => $ok ? 'succeeded' : 'failed',
            'providerRef' => (string) ($r['pg_txnid'] ?? $ref),
            'confirmedAmount' => $ok ? self::confirmed($r['amount']) : null,
            'reason' => $ok ? null : 'aamarPay status '.($r['pay_status'] ?? 'unknown'),
            'raw' => ['mer_txnid' => $ref, 'pay_status' => $r['pay_status'] ?? null, 'amount' => $r['amount'] ?? null],
        ];
    }
}
