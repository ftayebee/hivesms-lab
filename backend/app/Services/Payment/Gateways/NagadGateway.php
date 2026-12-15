<?php

namespace App\Services\Payment\Gateways;

use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * Nagad payment gateway (remote payment API v-0.2.0). Initialize and complete each send
 * sensitiveData encrypted with Nagad's public key (RSA PKCS#1) and signed with the merchant private
 * key (SHA256withRSA); Nagad's answer is decrypted with the merchant private key. A success is
 * only accepted after verify/payment says Success for OUR stored payment reference.
 */
class NagadGateway extends AbstractGateway
{
    private function base(): string
    {
        return $this->sandbox ? 'http://sandbox.mynagad.com:10080/remote-payment-gateway-1.0/api/dfs' : 'https://api.mynagad.com/api/dfs';
    }

    /** @return array<string, string> */
    private function headers(?string $ip): array
    {
        return ['X-KM-Api-Version' => 'v-0.2.0', 'X-KM-IP-V4' => $ip ?: '127.0.0.1', 'X-KM-Client-Type' => 'PC_WEB'];
    }

    public static function pem(string $key, string $type): string
    {
        $k = trim($key);
        if (str_contains($k, '-----BEGIN')) {
            return $k;
        }

        return "-----BEGIN {$type}-----\n".chunk_split((string) preg_replace('/\s+/', '', $k), 64, "\n")."-----END {$type}-----\n";
    }

    private function encrypt(array $data): string
    {
        $pub = openssl_pkey_get_public(self::pem($this->setting('pgPublicKey'), 'PUBLIC KEY'));
        if (! $pub || ! openssl_public_encrypt((string) json_encode($data), $out, $pub, OPENSSL_PKCS1_PADDING)) {
            throw new RuntimeException('Nagad: the PG public key is not usable.');
        }

        return base64_encode($out);
    }

    private function privateKey(): \OpenSSLAsymmetricKey
    {
        return openssl_pkey_get_private(self::pem($this->setting('merchantPrivateKey'), 'PRIVATE KEY')) ?: throw new RuntimeException('Nagad: the merchant private key is not usable.');
    }

    private function sign(array $data): string
    {
        if (! openssl_sign((string) json_encode($data), $sig, $this->privateKey(), OPENSSL_ALGO_SHA256)) {
            throw new RuntimeException('Nagad: signing failed.');
        }

        return base64_encode($sig);
    }

    /** @return array<string, mixed> */
    private function decrypt(string $b64): array
    {
        if (! openssl_private_decrypt((string) base64_decode($b64, true), $out, $this->privateKey(), OPENSSL_PKCS1_PADDING)) {
            return [];
        }

        return (array) json_decode($out, true);
    }

    public function createCheckout(array $req): array
    {
        $merchantId = $this->setting('merchantId');
        $orderId = self::orderRef();
        $dateTime = now('Asia/Dhaka')->format('YmdHis');
        $headers = $this->headers($req['clientIp'] ?? null);
        $s1 = ['merchantId' => $merchantId, 'datetime' => $dateTime, 'orderId' => $orderId, 'challenge' => bin2hex(random_bytes(20))];
        $init = (array) Http::withHeaders($headers)->acceptJson()->timeout(30)
            ->post($this->base()."/check-out/initialize/{$merchantId}/{$orderId}?purpose=ECOM_TXN", [
                'accountNumber' => $this->setting('merchantNumber'), 'dateTime' => $dateTime, 'sensitiveData' => $this->encrypt($s1), 'signature' => $this->sign($s1),
            ])->json();
        $plain = isset($init['sensitiveData']) ? $this->decrypt((string) $init['sensitiveData']) : [];
        if (empty($plain['paymentReferenceId']) || empty($plain['challenge'])) {
            $this->fail('initialize', $init);
        }
        $s2 = ['merchantId' => $merchantId, 'orderId' => $orderId, 'currencyCode' => '050', 'amount' => self::amount($req['total']), 'challenge' => (string) $plain['challenge']];
        $done = (array) Http::withHeaders($headers)->acceptJson()->timeout(30)
            ->post($this->base().'/check-out/complete/'.rawurlencode((string) $plain['paymentReferenceId']), [
                'sensitiveData' => $this->encrypt($s2), 'signature' => $this->sign($s2),
                'merchantCallbackURL' => $req['returnUrl'] ?? $req['successUrl'], 'additionalMerchantInfo' => ['paymentId' => $req['paymentId']],
            ])->json();
        if (($done['status'] ?? null) !== 'Success' || empty($done['callBackUrl'])) {
            $this->fail('complete', $done);
        }

        return ['type' => 'redirect', 'url' => (string) $done['callBackUrl'], 'providerRef' => (string) $plain['paymentReferenceId']];
    }

    public function handleCallback(array $query, array $form, array $context = []): ?array
    {
        $paymentId = self::paymentId($context, $query);
        $status = (string) ($query['status'] ?? '');
        if ($status !== 'Success') {
            return ['paymentId' => $paymentId, 'outcome' => $status === 'Aborted' ? 'cancelled' : 'failed', 'reason' => 'Nagad status '.($status ?: 'unknown')];
        }
        $ref = self::gatewayRef($context);
        if ($ref === null || ($query['payment_ref_id'] ?? null) !== $ref) {
            return ['paymentId' => $paymentId, 'outcome' => 'failed', 'reason' => 'Unknown Nagad payment reference'];
        }
        $r = (array) Http::withHeaders($this->headers(null))->acceptJson()->timeout(30)->get($this->base().'/verify/payment/'.rawurlencode($ref))->json();
        $ok = ($r['status'] ?? null) === 'Success' && (string) ($r['paymentRefId'] ?? $ref) === $ref && is_numeric($r['amount'] ?? null);

        return [
            'paymentId' => $paymentId, 'outcome' => $ok ? 'succeeded' : 'failed',
            'providerRef' => (string) ($r['issuerPaymentRefNo'] ?? $ref),
            'confirmedAmount' => $ok ? self::confirmed($r['amount']) : null,
            'reason' => $ok ? null : 'Nagad status '.($r['status'] ?? 'unknown'),
            'raw' => ['paymentRefId' => $ref, 'status' => $r['status'] ?? null, 'amount' => $r['amount'] ?? null],
        ];
    }
}
