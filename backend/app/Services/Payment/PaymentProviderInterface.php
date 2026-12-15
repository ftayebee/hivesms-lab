<?php

namespace App\Services\Payment;

/**
 * Payment gateway contract (port of services/payments/types.ts). The top-up flow depends only on
 * this; adding bKash/Nagad/cards means one adapter registered in PaymentProviderManager.
 */
interface PaymentProviderInterface
{
    public function key(): string;

    public function displayName(): string;

    public function description(): string;

    /** False until tested end-to-end against the provider's sandbox. */
    public function verified(): bool;

    /**
     * returnUrl is the browser return without a status (for gateways with a single callback URL);
     * clientIp is the customer's IP when known.
     *
     * @param  array{paymentId: string, total: string, currency: string, description: string, customer: array{name: string, email: string, phone: ?string, organization: string}, successUrl: string, failUrl: string, cancelUrl: string, callbackUrl: string, returnUrl?: string, clientIp?: ?string}  $req
     * @return array{type: 'redirect', url: string, providerRef?: ?string}|array{type: 'manual', instructions: string}
     */
    public function createCheckout(array $req): array;

    /**
     * Verifies a browser return / IPN with the gateway. Null when callbacks are not supported.
     * $context: body (raw request body, for signed webhooks), headers (lower-case names) and
     * payment (id, gatewayRef = the reference this adapter returned at checkout, total) when the
     * callback names a known payment.
     *
     * @param  array<string, mixed>  $query
     * @param  array<string, mixed>  $form
     * @param  array{body?: string, headers?: array<string, string>, payment?: ?array{id: string, gatewayRef: ?string, total: string}}  $context
     * @return array{paymentId: string, outcome: 'succeeded'|'failed'|'cancelled', providerRef?: ?string, confirmedAmount?: ?string, reason?: ?string, raw?: mixed}|null
     */
    public function handleCallback(array $query, array $form, array $context = []): ?array;
}
