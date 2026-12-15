<?php

namespace App\Services\Payment\Gateways;

use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * Stripe Checkout (hosted page), charged in BDT. Success is confirmed by retrieving the Checkout
 * Session with the secret key (payment_status=paid, currency bdt, client_reference_id = our
 * payment), both on the browser return and on the signed webhook (checkout.session.completed /
 * async_payment_succeeded). The webhook needs the endpoint's signing secret; without it webhooks
 * are ignored and the browser return alone credits the payment.
 */
class StripeGateway extends AbstractGateway
{
    private const API = 'https://api.stripe.com/v1';

    private const TOLERANCE = 300;

    public function createCheckout(array $req): array
    {
        $cents = (int) str_replace('.', '', self::amount($req['total']));
        $sep = str_contains($req['successUrl'], '?') ? '&' : '?';
        $res = Http::asForm()->withToken($this->setting('secretKey'))->timeout(20)->post(self::API.'/checkout/sessions', [
            'mode' => 'payment',
            'client_reference_id' => $req['paymentId'],
            'customer_email' => $req['customer']['email'],
            'success_url' => $req['successUrl'].$sep.'session_id={CHECKOUT_SESSION_ID}',
            'cancel_url' => $req['cancelUrl'],
            'line_items' => [['quantity' => 1, 'price_data' => ['currency' => 'bdt', 'unit_amount' => $cents, 'product_data' => ['name' => $req['description']]]]],
            'metadata' => ['paymentId' => $req['paymentId']],
            'payment_intent_data' => ['metadata' => ['paymentId' => $req['paymentId']]],
        ]);
        $body = (array) $res->json();
        if (! $res->successful() || empty($body['url']) || empty($body['id'])) {
            $this->fail('checkout session', (array) ($body['error'] ?? []));
        }

        return ['type' => 'redirect', 'url' => (string) $body['url'], 'providerRef' => (string) $body['id']];
    }

    public function handleCallback(array $query, array $form, array $context = []): ?array
    {
        $body = (string) ($context['body'] ?? '');
        $event = str_starts_with(ltrim($body), '{') ? json_decode($body, true) : null;
        if (is_array($event) && isset($event['type'], $event['data']['object'])) {
            return $this->webhook($event, $body, (string) ($context['headers']['stripe-signature'] ?? ''), $context);
        }
        $paymentId = self::paymentId($context, $query);
        if ($b = self::browserOutcome($query, $paymentId)) {
            return $b;
        }
        $sessionId = (string) ($query['session_id'] ?? '');
        if ($sessionId === '' || ($sessionId !== self::gatewayRef($context) && self::gatewayRef($context) !== null)) {
            return ['paymentId' => $paymentId, 'outcome' => 'failed', 'reason' => 'Unknown checkout session'];
        }

        return $this->verify($sessionId, $paymentId);
    }

    /** @param array<string, mixed> $event @param array<string, mixed> $context */
    private function webhook(array $event, string $body, string $signature, array $context): ?array
    {
        $secret = $this->secrets['webhookSecret'] ?? '';
        if ($secret === '') {
            return null; // webhooks not configured: rely on the browser return
        }
        if (! self::validSignature($body, $signature, $secret)) {
            throw new RuntimeException('Invalid Stripe webhook signature.');
        }
        if (! in_array($event['type'], ['checkout.session.completed', 'checkout.session.async_payment_succeeded'], true)) {
            return null;
        }
        $session = (array) $event['data']['object'];

        return $this->verify((string) ($session['id'] ?? ''), self::paymentId($context, ['payment' => $session['client_reference_id'] ?? '']));
    }

    /** @return array<string, mixed> */
    private function verify(string $sessionId, string $paymentId): array
    {
        $s = (array) Http::withToken($this->setting('secretKey'))->timeout(20)->get(self::API.'/checkout/sessions/'.rawurlencode($sessionId))->json();
        $ok = ($s['payment_status'] ?? null) === 'paid' && ($s['currency'] ?? null) === 'bdt' && ($s['client_reference_id'] ?? null) === $paymentId && is_int($s['amount_total'] ?? null);
        $amount = is_int($s['amount_total'] ?? null) ? sprintf('%d.%02d', intdiv($s['amount_total'], 100), $s['amount_total'] % 100) : null;
        $intent = $s['payment_intent'] ?? null;

        return [
            'paymentId' => $paymentId, 'outcome' => $ok ? 'succeeded' : 'failed',
            'providerRef' => is_array($intent) ? ($intent['id'] ?? $sessionId) : ($intent ?? $sessionId),
            'confirmedAmount' => $ok ? $amount : null,
            'reason' => $ok ? null : 'Checkout session is '.($s['payment_status'] ?? 'unknown'),
            'raw' => ['session' => $sessionId, 'payment_status' => $s['payment_status'] ?? null, 'amount_total' => $s['amount_total'] ?? null],
        ];
    }

    /** Stripe-Signature: t=<ts>,v1=<hex hmac-sha256 of "<ts>.<body>">; five-minute tolerance. */
    public static function validSignature(string $body, string $header, string $secret, ?int $now = null): bool
    {
        $t = null;
        $sigs = [];
        foreach (explode(',', $header) as $part) {
            [$k, $v] = array_pad(explode('=', trim($part), 2), 2, '');
            if ($k === 't') {
                $t = $v;
            } elseif ($k === 'v1') {
                $sigs[] = $v;
            }
        }
        if ($t === null || ! ctype_digit($t) || abs(($now ?? time()) - (int) $t) > self::TOLERANCE) {
            return false;
        }
        $expected = hash_hmac('sha256', "{$t}.{$body}", $secret);
        foreach ($sigs as $sig) {
            if (hash_equals($expected, $sig)) {
                return true;
            }
        }

        return false;
    }
}
