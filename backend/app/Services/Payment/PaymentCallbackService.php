<?php

namespace App\Services\Payment;

use App\Models\InboundWebhookEvent;
use App\Models\Payment;
use App\Models\PaymentMethod;
use App\Services\Payment\Gateways\GatewayFactory;
use App\Support\Crypto;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\Log;

/**
 * Browser returns and server-to-server IPNs (port of services/payments/callbacks.ts). The adapter
 * re-validates the result with the gateway; this applies it idempotently and records the event.
 * Failure/cancel callbacks cannot be verified with the gateway, so they never change state —
 * otherwise anyone could fail someone else's pending payment.
 *
 * Gateway payment methods (docs/26): the callback names our payment (?payment=<id>, which every
 * URL we hand a gateway carries, or the Stripe event's metadata). The adapter is built from that
 * payment's own method and credentials and is given our stored gateway reference, so it verifies
 * the transaction we started rather than whatever the request claims.
 */
class PaymentCallbackService
{
    public function __construct(private readonly PaymentProviderManager $providers, private readonly PaymentService $payments) {}

    /**
     * @param  array{body?: string, headers?: array<string, string>}  $request
     * @return array{paymentId: ?string, outcome: string}
     */
    public function process(string $providerKey, array $query, array $form, array $request = []): array
    {
        $hinted = $this->hintedPayment($providerKey, $query, $form, (string) ($request['body'] ?? ''));
        $method = $hinted?->paymentMethodId ? PaymentMethod::withTrashed()->find($hinted->paymentMethodId) : null;
        if ($method && $method->isGateway() && $method->type->gatewayKey() === $providerKey) {
            $provider = GatewayFactory::make($method);
            $context = $request + ['payment' => ['id' => $hinted->id, 'gatewayRef' => $hinted->metadata['gatewayRef'] ?? $hinted->providerRef, 'total' => (string) $hinted->total]];
        } else {
            $provider = $this->providers->provider($providerKey);
            $context = $request + ['payment' => null];
        }
        $result = $provider?->handleCallback($query, $form, $context);
        if (! $result) {
            return ['paymentId' => null, 'outcome' => 'unsupported'];
        }
        $payment = Payment::query()->find($result['paymentId'], ['id', 'provider']);
        $eventKey = "payment:{$providerKey}:{$result['paymentId']}:{$result['outcome']}:".substr(Crypto::sha256(http_build_query($form).http_build_query($query).($request['body'] ?? '')), 0, 16);
        try {
            InboundWebhookEvent::query()->forceCreate([
                'provider' => $providerKey, 'kind' => 'payment', 'eventKey' => $eventKey,
                'signatureValid' => $result['outcome'] === 'succeeded' ? true : null,
                'payload' => $result['raw'] ?? ['outcome' => $result['outcome']],
                'status' => $payment ? 'PROCESSED' : 'IGNORED', 'processedAt' => now(),
            ]);
        } catch (UniqueConstraintViolationException) {
            // duplicate delivery of the same callback: completion below is idempotent anyway
        }
        if (! $payment || $payment->provider !== $providerKey || ($hinted && $method && $payment->id !== $hinted->id)) {
            Log::warning('payment callback for unknown payment', ['provider' => $providerKey, 'paymentId' => $result['paymentId']]);

            return ['paymentId' => null, 'outcome' => 'unknown_payment'];
        }
        if ($result['outcome'] === 'succeeded' && ($result['confirmedAmount'] ?? null) === null) {
            // A gateway success without a server-verified amount is never credited.
            Log::error('payment callback success without a verified amount ignored', ['provider' => $providerKey, 'paymentId' => $payment->id]);

            return ['paymentId' => $payment->id, 'outcome' => 'unverified'];
        }
        if ($result['outcome'] === 'succeeded') {
            $this->payments->complete($payment->id, ['type' => 'SYSTEM'], $result['providerRef'] ?? null, $result['confirmedAmount'] ?? null, "{$providerKey} callback");
        } else {
            Log::info('unverified non-success payment callback recorded', ['provider' => $providerKey, 'paymentId' => $payment->id, 'outcome' => $result['outcome'], 'reason' => $result['reason'] ?? null]);
        }

        return ['paymentId' => $payment->id, 'outcome' => $result['outcome']];
    }

    /** The payment a callback names: ?payment=, SSLCommerz tran_id, or a Stripe event's metadata. */
    private function hintedPayment(string $providerKey, array $query, array $form, string $body): ?Payment
    {
        $id = $query['payment'] ?? $form['tran_id'] ?? $query['tran_id'] ?? null;
        if ($id === null && $providerKey === 'stripe' && str_starts_with(ltrim($body), '{')) {
            $obj = json_decode($body, true)['data']['object'] ?? [];
            $id = $obj['metadata']['paymentId'] ?? $obj['client_reference_id'] ?? null;
        }
        if (! is_string($id) || ! preg_match('/^[0-9a-f-]{36}$/i', $id)) {
            return null;
        }

        return Payment::query()->where('provider', $providerKey)->find($id, ['id', 'provider', 'providerRef', 'paymentMethodId', 'metadata', 'total']);
    }
}
