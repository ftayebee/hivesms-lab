<?php

namespace App\Services\Payment\Gateways;

use Illuminate\Support\Facades\Http;

/**
 * bKash tokenized checkout (PGW v1.2.0-beta), without agreement (mode 0011). bKash redirects the
 * browser to our callback with paymentID and status; a success is only accepted after Execute
 * Payment (or Query Payment, if it was already executed) says Completed for OUR stored paymentID.
 */
class BkashGateway extends AbstractGateway
{
    private function base(): string
    {
        return $this->sandbox ? 'https://tokenized.sandbox.bka.sh/v1.2.0-beta' : 'https://tokenized.pay.bka.sh/v1.2.0-beta';
    }

    private function token(): string
    {
        $r = (array) Http::withHeaders(['username' => $this->setting('username'), 'password' => $this->setting('password')])->acceptJson()->timeout(20)
            ->post($this->base().'/tokenized/checkout/token/grant', ['app_key' => $this->setting('appKey'), 'app_secret' => $this->setting('appSecret')])->json();
        if (empty($r['id_token'])) {
            $this->fail('token grant', $r);
        }

        return (string) $r['id_token'];
    }

    /** @return array<string, mixed> */
    private function call(string $token, string $path, array $body): array
    {
        return (array) Http::withHeaders(['Authorization' => $token, 'X-App-Key' => $this->setting('appKey')])->acceptJson()->timeout(30)
            ->post($this->base().'/tokenized/checkout/'.$path, $body)->json();
    }

    public function createCheckout(array $req): array
    {
        $r = $this->call($this->token(), 'create', [
            'mode' => '0011', 'payerReference' => $req['customer']['phone'] ?: 'SMSFLOW', 'callbackURL' => $req['returnUrl'] ?? $req['successUrl'],
            'amount' => self::amount($req['total']), 'currency' => 'BDT', 'intent' => 'sale', 'merchantInvoiceNumber' => substr(str_replace('-', '', $req['paymentId']), 0, 32),
        ]);
        if (($r['statusCode'] ?? null) !== '0000' || empty($r['bkashURL']) || empty($r['paymentID'])) {
            $this->fail('create payment', $r);
        }

        return ['type' => 'redirect', 'url' => (string) $r['bkashURL'], 'providerRef' => (string) $r['paymentID']];
    }

    public function handleCallback(array $query, array $form, array $context = []): ?array
    {
        $paymentId = self::paymentId($context, $query);
        $status = strtolower((string) ($query['status'] ?? ''));
        if ($status === 'cancel') {
            return ['paymentId' => $paymentId, 'outcome' => 'cancelled', 'reason' => 'Cancelled by customer'];
        }
        if ($status !== 'success') {
            return ['paymentId' => $paymentId, 'outcome' => 'failed', 'reason' => 'bKash status '.($status ?: 'unknown')];
        }
        $ref = self::gatewayRef($context);
        if ($ref === null || ($query['paymentID'] ?? null) !== $ref) {
            return ['paymentId' => $paymentId, 'outcome' => 'failed', 'reason' => 'Unknown bKash paymentID'];
        }
        $token = $this->token();
        $r = $this->call($token, 'execute', ['paymentID' => $ref]);
        if (($r['transactionStatus'] ?? null) !== 'Completed') {
            $r = $this->call($token, 'payment/status', ['paymentID' => $ref]); // already executed, or execute timed out
        }
        $ok = ($r['transactionStatus'] ?? null) === 'Completed' && ($r['paymentID'] ?? $ref) === $ref && ($r['currency'] ?? 'BDT') === 'BDT' && is_numeric($r['amount'] ?? null);

        return [
            'paymentId' => $paymentId, 'outcome' => $ok ? 'succeeded' : 'failed',
            'providerRef' => (string) ($r['trxID'] ?? $ref),
            'confirmedAmount' => $ok ? self::confirmed($r['amount']) : null,
            'reason' => $ok ? null : 'bKash transaction '.($r['transactionStatus'] ?? ($r['statusMessage'] ?? 'unknown')),
            'raw' => ['paymentID' => $ref, 'transactionStatus' => $r['transactionStatus'] ?? null, 'trxID' => $r['trxID'] ?? null, 'amount' => $r['amount'] ?? null],
        ];
    }
}
