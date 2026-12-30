<?php

namespace App\Services\Payment\Gateways;

use App\Models\PaymentMethod;
use App\Services\Payment\PaymentProviderInterface;
use App\Support\Money;
use Illuminate\Support\Facades\Log;
use RuntimeException;

/**
 * Shared plumbing for the payment-method gateways (docs/26). Each adapter is built from one
 * payment_methods row: its settings (gatewayConfig), decrypted secrets and sandbox flag.
 *
 * Rules every adapter follows (same as SSLCommerz): success is only reported after a
 * server-to-server check with the gateway, using our own stored reference rather than anything the
 * browser sent; the confirmed amount is always returned so PaymentService can compare it with the
 * expected total; failure/cancel results never change a payment (PaymentCallbackService).
 */
abstract class AbstractGateway implements PaymentProviderInterface
{
    /** @var array<string, string|null> */
    protected array $config;

    /** @var array<string, string> */
    protected array $secrets;

    protected bool $sandbox;

    public function __construct(public readonly PaymentMethod $method)
    {
        $this->config = (array) ($method->gatewayConfig ?? []);
        $this->secrets = $method->secrets();
        $this->sandbox = (bool) $method->sandbox;
    }

    public function key(): string
    {
        return (string) $this->method->type->gatewayKey();
    }

    public function displayName(): string
    {
        return $this->method->displayName;
    }

    public function description(): string
    {
        return $this->method->instructions ?: (string) GatewayCatalog::for($this->method->type)['description'];
    }

    /** No adapter has been run against a real sandbox account yet (see docs/26 before going live). */
    public function verified(): bool
    {
        return false;
    }

    protected function setting(string $name): string
    {
        $v = $this->secrets[$name] ?? $this->config[$name] ?? '';
        if ($v === '' || $v === null) {
            throw new RuntimeException("{$this->key()}: {$name} is not configured.");
        }

        return (string) $v;
    }

    /** Our order reference for gateways that limit its length or characters: SF + 16 digits. */
    protected static function orderRef(): string
    {
        return 'SF'.now('Asia/Dhaka')->format('ymdHis').random_int(1000, 9999);
    }

    protected static function amount(string $total): string
    {
        return Money::round($total, 2);
    }

    /** Amount as the gateway reported it, or null when missing/not numeric (never credited). */
    protected static function confirmed(mixed $v): ?string
    {
        return is_numeric($v) ? Money::round((string) $v, 2) : null;
    }

    /** @param array<string, mixed> $context */
    protected static function gatewayRef(array $context): ?string
    {
        $ref = $context['payment']['gatewayRef'] ?? null;

        return $ref === null || $ref === '' ? null : (string) $ref;
    }

    /** @param array<string, mixed> $context */
    protected static function paymentId(array $context, array $query = []): string
    {
        $id = (string) ($context['payment']['id'] ?? $query['payment'] ?? '');
        if ($id === '') {
            throw new RuntimeException('Callback does not name a payment.');
        }

        return $id;
    }

    /** Browser came back from a cancel/fail URL: report it (never changes state). @return array<string, mixed>|null */
    protected static function browserOutcome(array $query, string $paymentId): ?array
    {
        return match (strtolower((string) ($query['status'] ?? ''))) {
            'cancel', 'cancelled' => ['paymentId' => $paymentId, 'outcome' => 'cancelled', 'reason' => 'Cancelled by customer'],
            'fail', 'failed', 'failure' => ['paymentId' => $paymentId, 'outcome' => 'failed', 'reason' => 'Payment failed at the gateway'],
            default => null,
        };
    }

    protected function fail(string $what, array $response = []): never
    {
        Log::error("{$this->key()} {$what} failed", ['provider' => $this->key(), 'method' => $this->method->id, 'response' => array_intersect_key($response, array_flip(['status', 'statusCode', 'statusMessage', 'message', 'reason', 'errorMessage', 'ErrorMessage', 'ErrorCode', 'sp_code', 'sp_message', 'result', 'error']))]);

        throw new RuntimeException("Could not start the {$this->method->displayName} payment.");
    }
}
