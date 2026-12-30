<?php

namespace App\Services\Payment\Gateways;

use Illuminate\Support\Facades\Http;

/**
 * EPS (Easy Payment System) hosted checkout, API v1. Every request carries x-hash =
 * base64(HMAC-SHA512(hashKey, <value>)): the username for GetToken, the merchant transaction id
 * for the others. Success is confirmed with CheckMerchantTransactionStatus for OUR stored
 * merchantTransactionId (never the one in the browser URL).
 */
class EpsGateway extends AbstractGateway
{
    private function base(): string
    {
        return $this->sandbox ? 'https://sandboxpgapi.eps.com.bd/v1' : 'https://pgapi.eps.com.bd/v1';
    }

    private function hash(string $value): string
    {
        return base64_encode(hash_hmac('sha512', $value, $this->setting('hashKey'), true));
    }

    private function token(): string
    {
        $username = $this->setting('username');
        $r = (array) Http::withHeaders(['x-hash' => $this->hash($username)])->acceptJson()->timeout(20)
            ->post($this->base().'/Auth/GetToken', ['userName' => $username, 'password' => $this->setting('password')])->json();
        if (empty($r['token'])) {
            $this->fail('token', $r);
        }

        return (string) $r['token'];
    }

    public function createCheckout(array $req): array
    {
        $ref = self::orderRef();
        $amount = self::amount($req['total']);
        $c = $req['customer'];
        $r = (array) Http::withToken($this->token())->withHeaders(['x-hash' => $this->hash($ref)])->acceptJson()->timeout(20)
            ->post($this->base().'/EPSEngine/InitializeEPS', [
                'merchantId' => $this->setting('merchantId'), 'storeId' => $this->setting('storeId'),
                'CustomerOrderId' => $req['paymentId'], 'merchantTransactionId' => $ref, 'transactionTypeId' => 1, 'totalAmount' => (float) $amount,
                'successUrl' => $req['successUrl'], 'failUrl' => $req['failUrl'], 'cancelUrl' => $req['cancelUrl'],
                'customerName' => $c['name'], 'customerEmail' => $c['email'], 'customerPhone' => $c['phone'] ?: '01000000000',
                'customerAddress' => 'Dhaka', 'customerCity' => 'Dhaka', 'customerState' => 'Dhaka', 'customerPostcode' => '1200', 'customerCountry' => 'BD',
                'productName' => $req['description'], 'productProfile' => 'non-physical-goods', 'productCategory' => 'SMS credit',
                'ProductList' => [['ProductName' => $req['description'], 'NoOfItem' => '1', 'ProductProfile' => 'non-physical-goods', 'ProductCategory' => 'SMS credit', 'ProductPrice' => $amount]],
                'ipAddress' => $req['clientIp'] ?? '127.0.0.1',
            ])->json();
        $url = $r['RedirectURL'] ?? $r['redirectURL'] ?? null;
        if (! $url) {
            $this->fail('InitializeEPS', $r);
        }

        return ['type' => 'redirect', 'url' => (string) $url, 'providerRef' => $ref];
    }

    public function handleCallback(array $query, array $form, array $context = []): ?array
    {
        $paymentId = self::paymentId($context, $query);
        if ($b = self::browserOutcome($query, $paymentId)) {
            return $b;
        }
        $ref = self::gatewayRef($context);
        if ($ref === null) {
            return ['paymentId' => $paymentId, 'outcome' => 'failed', 'reason' => 'Payment has no EPS transaction'];
        }
        $r = (array) Http::withToken($this->token())->withHeaders(['x-hash' => $this->hash($ref)])->acceptJson()->timeout(20)
            ->get($this->base().'/EPSEngine/CheckMerchantTransactionStatus', ['merchantTransactionId' => $ref])->json();
        $r = array_change_key_case($r, CASE_LOWER);
        $ok = strcasecmp((string) ($r['status'] ?? ''), 'Success') === 0 && (string) ($r['merchanttransactionid'] ?? '') === $ref && is_numeric($r['totalamount'] ?? null);

        return [
            'paymentId' => $paymentId, 'outcome' => $ok ? 'succeeded' : 'failed',
            'providerRef' => (string) ($r['epstransactionid'] ?? $r['transactionid'] ?? $ref),
            'confirmedAmount' => $ok ? self::confirmed($r['totalamount']) : null,
            'reason' => $ok ? null : 'EPS status '.($r['status'] ?? 'unknown'),
            'raw' => ['status' => $r['status'] ?? null, 'merchantTransactionId' => $ref, 'amount' => $r['totalamount'] ?? null],
        ];
    }
}
