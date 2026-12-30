<?php

namespace Tests\Feature;

use App\Models\AuditLog;
use App\Models\Payment;
use App\Models\PaymentMethod;
use App\Models\User;
use App\Models\WalletTransaction;
use App\Services\Auth\PasswordHasher;
use App\Services\Auth\SessionService;
use App\Services\Payment\Gateways\NagadGateway;
use App\Services\Payment\Gateways\StripeGateway;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Illuminate\Testing\TestResponse;
use Tests\Concerns\BuildsTenants;
use Tests\TestCase;

/**
 * Online payment gateways configured as payment methods (docs/26): per-type fields, write-only
 * encrypted secrets, and for every gateway a checkout plus a gateway-verified callback that
 * credits exactly once. Gateway APIs are faked from their public docs; none of this has been run
 * against a real sandbox account yet.
 */
class PaymentGatewayTest extends TestCase
{
    use BuildsTenants;
    use RefreshDatabase;

    private const PASSWORD = 'correct horse battery staple';

    /** BDT 1,000 top-up + 15% VAT */
    private const TOTAL = '1150.00';

    protected function setUp(): void
    {
        parent::setUp();
        config(['smsflow.features.manual_topups' => true, 'smsflow.frontend_url' => 'https://panel.test']);
        Mail::fake();
    }

    private function superAdmin(): array
    {
        $user = User::factory()->platformRole('SUPER_ADMIN')->create(['passwordHash' => app(PasswordHasher::class)->hash(self::PASSWORD)]);

        return ['Authorization' => 'Bearer '.app(SessionService::class)->create($user->id, null, false, '127.0.0.1', 'phpunit')['token']];
    }

    private function addMethod(array $sa, string $type, array $config, array $over = []): TestResponse
    {
        return $this->postJson('/api/v1/admin/payment-methods', $over + [
            'type' => $type, 'displayName' => "{$type} checkout", 'config' => $config, 'sandbox' => true, 'currentPassword' => self::PASSWORD,
        ], $sa);
    }

    /** @return array{0: array, 1: Payment, 2: array} tenant, pending payment, checkout */
    private function checkout(string $methodId): array
    {
        $t = $this->tenant('0');
        $r = $this->postJson('/api/v1/app/payments', ['amount' => 1000, 'provider' => "gw:{$methodId}"], $t['headers'])->assertCreated();

        return [$t, Payment::query()->findOrFail($r->json('data.payment.id')), $r->json('data.checkout')];
    }

    private function assertCreditedOnce(array $t, Payment $p, string $ref): void
    {
        $this->assertSame('1000.0000', $this->balance($t['org']));
        $this->assertSame(1, WalletTransaction::query()->where('reason', 'TOPUP')->count());
        $this->assertSame(['SUCCEEDED', $ref], [$p->refresh()->status->value, $p->providerRef]);
    }

    private function assertNotCredited(array $t, Payment $p): void
    {
        $this->assertSame('0.0000', $this->balance($t['org']));
        $this->assertSame('PENDING', $p->refresh()->status->value);
    }

    // ─── Admin: fields per type, secrets ───

    public function test_catalog_lists_every_type_with_its_own_fields(): void
    {
        $r = $this->getJson('/api/v1/admin/payment-methods/catalog', $this->superAdmin())->assertOk();
        $byType = collect($r->json('data'))->keyBy('type');
        $this->assertSame(['BKASH', 'NAGAD', 'ROCKET', 'BANK', 'OTHER', 'STRIPE', 'SSLCOMMERZ', 'EPS', 'BKASH_PGW', 'NAGAD_PGW', 'AAMARPAY', 'SHURJOPAY'], $byType->keys()->all());
        $names = fn (string $type) => array_column($byType[$type]['fields'], 'name');
        $this->assertSame(['publishableKey', 'secretKey', 'webhookSecret'], $names('STRIPE'));
        $this->assertSame(['storeId', 'storePassword'], $names('SSLCOMMERZ'));
        $this->assertSame(['merchantId', 'storeId', 'username', 'password', 'hashKey'], $names('EPS'));
        $this->assertSame(['username', 'password', 'appKey', 'appSecret'], $names('BKASH_PGW'));
        $this->assertSame(['merchantId', 'merchantNumber', 'pgPublicKey', 'merchantPrivateKey'], $names('NAGAD_PGW'));
        $this->assertSame(['storeId', 'signatureKey'], $names('AAMARPAY'));
        $this->assertSame(['username', 'password', 'orderPrefix'], $names('SHURJOPAY'));
        $this->assertSame(['accountNumber', 'accountName', 'bankName', 'branchName', 'routingNumber', 'accountType'], $names('BANK'));
        $this->assertStringContainsString('https://panel.test/api/v1/webhooks/payments/stripe', $byType['STRIPE']['setup']);
        $this->assertSame('gateway', $byType['EPS']['group']);
        $this->assertSame('manual', $byType['BKASH']['group']);
        $this->getJson('/api/v1/admin/payment-methods/catalog', $this->tenant()['headers'])->assertForbidden();
    }

    public function test_gateway_secrets_are_required_encrypted_write_only_and_kept_when_blank(): void
    {
        $sa = $this->superAdmin();
        $config = ['username' => 'sandboxTokenizedUser02', 'password' => 'pw-1', 'appKey' => 'app-key', 'appSecret' => 'app-secret-1'];
        $this->addMethod($sa, 'BKASH_PGW', ['appSecret' => ''] + $config)->assertStatus(422)->assertJsonPath('error.details.field', 'config.appSecret');
        $this->addMethod($sa, 'BKASH_PGW', $config, ['currentPassword' => 'wrong'])->assertStatus(422);
        $r = $this->addMethod($sa, 'BKASH_PGW', $config)->assertCreated();
        $id = $r->json('data.id');
        $r->assertJsonPath('data.kind', 'gateway')->assertJsonPath('data.config.username', 'sandboxTokenizedUser02')->assertJsonPath('data.secretsSet.appSecret', true)
            ->assertJsonPath('data.sandbox', true)->assertJsonMissingPath('data.config.appSecret')->assertJsonMissingPath('data.credentials');
        $this->assertStringNotContainsString('app-secret-1', (string) $r->getContent());
        $raw = (string) PaymentMethod::query()->whereKey($id)->value('credentials');
        $this->assertStringStartsWith('v1.', $raw);
        $this->assertStringNotContainsString('app-secret-1', $raw);

        // Update with blank secrets keeps them; a new value replaces just that one.
        $this->putJson("/api/v1/admin/payment-methods/{$id}", ['type' => 'BKASH_PGW', 'displayName' => 'bKash', 'sandbox' => false, 'currentPassword' => self::PASSWORD,
            'config' => ['username' => 'liveUser', 'password' => '', 'appKey' => 'app-key', 'appSecret' => 'app-secret-2']], $sa)->assertOk();
        $m = PaymentMethod::query()->findOrFail($id);
        $this->assertSame(['password' => 'pw-1', 'appSecret' => 'app-secret-2'], $m->secrets());
        $this->assertFalse($m->sandbox);
        $log = AuditLog::query()->where('action', 'payment_method.update')->firstOrFail();
        $this->assertSame(['appSecret'], $log->metadata['secretsChanged']);
        $this->assertStringNotContainsString('app-secret', json_encode($log->metadata));
        $this->assertSame('liveUser', $log->metadata['after']['gatewayConfig']['username']);

        // A gateway cannot switch type (its secrets belong to that gateway).
        $this->putJson("/api/v1/admin/payment-methods/{$id}", ['type' => 'BKASH', 'displayName' => 'bKash number', 'accountNumber' => '01700000000', 'currentPassword' => self::PASSWORD], $sa)
            ->assertStatus(422)->assertJsonPath('error.details.field', 'type');
    }

    public function test_field_formats_follow_the_catalog(): void
    {
        $sa = $this->superAdmin();
        $this->addMethod($sa, 'STRIPE', ['publishableKey' => 'pk_test_abc', 'secretKey' => 'sk_live_abc'])->assertStatus(422)->assertJsonPath('error.details.field', 'config.secretKey');
        $this->addMethod($sa, 'STRIPE', ['publishableKey' => 'nope', 'secretKey' => 'sk_test_abc'])->assertStatus(422)->assertJsonPath('error.details.field', 'config.publishableKey');
        $this->addMethod($sa, 'STRIPE', ['publishableKey' => 'pk_live_abc', 'secretKey' => 'sk_live_abc'], ['sandbox' => true])->assertCreated()->assertJsonPath('data.sandbox', false);
        $this->addMethod($sa, 'NAGAD_PGW', ['merchantId' => '683002007104225', 'merchantNumber' => '123', 'pgPublicKey' => 'x', 'merchantPrivateKey' => 'y'])
            ->assertStatus(422)->assertJsonPath('error.details.field', 'config.merchantNumber');
        $this->addMethod($sa, 'SHURJOPAY', ['username' => 'sp', 'password' => 'p', 'orderPrefix' => 'sp-1'])->assertStatus(422)->assertJsonPath('error.details.field', 'config.orderPrefix');
        // Manual types keep their rules.
        $this->postJson('/api/v1/admin/payment-methods', ['type' => 'BANK', 'displayName' => 'Bank', 'accountNumber' => '1234567890', 'currentPassword' => self::PASSWORD], $sa)
            ->assertStatus(422)->assertJsonPath('error.details.field', 'accountName');
    }

    public function test_gateways_are_offered_at_checkout_and_never_as_manual_receiving_accounts(): void
    {
        $sa = $this->superAdmin();
        $gw = $this->addMethod($sa, 'AAMARPAY', ['storeId' => 'aamarpaytest', 'signatureKey' => 'dbb74894e82415a2f7ff0ec3a97e4183'])->json('data.id');
        $manual = $this->postJson('/api/v1/admin/payment-methods', ['type' => 'BKASH', 'displayName' => 'bKash number', 'accountNumber' => '01700000000', 'currentPassword' => self::PASSWORD], $sa)->json('data.id');
        $off = $this->addMethod($sa, 'AAMARPAY', ['storeId' => 'x', 'signatureKey' => 'y'], ['active' => false])->json('data.id');
        $t = $this->tenant();
        $providers = $this->getJson('/api/v1/app/payments/methods', $t['headers'])->assertOk()->json('data.providers');
        $gateways = array_values(array_filter($providers, fn ($p) => str_starts_with($p['key'], 'gw:')));
        $this->assertSame([["gw:{$gw}", 'AAMARPAY', true]], array_map(fn ($p) => [$p['key'], $p['type'], $p['sandbox']], $gateways));
        $this->assertSame([$manual], array_column($this->getJson('/api/v1/app/payment-methods', $t['headers'])->json('data.methods'), 'id'));
        $this->postJson('/api/v1/app/topup-requests', ['paymentMethodId' => $gw, 'amount' => 1000, 'transactionId' => 'BK9X7Y6Z', 'senderNumber' => '01811111111', 'paidAt' => '2026-12-01T10:00'], $t['headers'])->assertNotFound();
        $this->postJson('/api/v1/app/payments', ['amount' => 1000, 'provider' => "gw:{$off}"], $t['headers'])->assertStatus(422);
        $this->postJson('/api/v1/app/payments', ['amount' => 1000, 'provider' => "gw:{$manual}"], $t['headers'])->assertStatus(422);
    }

    // ─── Stripe ───

    private function stripe(array $sa, ?string $webhookSecret = 'whsec_test123'): string
    {
        return $this->addMethod($sa, 'STRIPE', ['publishableKey' => 'pk_test_abc', 'secretKey' => 'sk_test_abc', 'webhookSecret' => $webhookSecret])->assertCreated()->json('data.id');
    }

    private static function stripeSession(string $paymentId, array $over = []): array
    {
        return $over + ['id' => 'cs_test_1', 'client_reference_id' => $paymentId, 'payment_status' => 'paid', 'currency' => 'bdt', 'amount_total' => 115000, 'payment_intent' => 'pi_1'];
    }

    public function test_stripe_checkout_return_and_signed_webhook_credit_once(): void
    {
        $id = $this->stripe($this->superAdmin());
        Http::fake(['api.stripe.com/v1/checkout/sessions' => Http::response(['id' => 'cs_test_1', 'url' => 'https://checkout.stripe.com/c/pay/cs_test_1'])]);
        [$t, $p, $c] = $this->checkout($id);
        $this->assertSame(['redirect', 'https://checkout.stripe.com/c/pay/cs_test_1'], [$c['type'], $c['url']]);
        Http::assertSent(fn (HttpRequest $r) => $r->hasHeader('Authorization', 'Bearer sk_test_abc') && (int) $r['line_items'][0]['price_data']['unit_amount'] === 115000
            && $r['line_items'][0]['price_data']['currency'] === 'bdt' && $r['client_reference_id'] === $p->id
            && str_starts_with($r['success_url'], "https://panel.test/api/v1/payments/stripe/return?status=success&payment={$p->id}&session_id={CHECKOUT_SESSION_ID}"));
        $this->assertSame([$id, 'cs_test_1'], [$p->paymentMethodId, $p->metadata['gatewayRef']]);

        Http::fake(['api.stripe.com/v1/checkout/sessions/cs_test_1' => Http::response(self::stripeSession($p->id))]);
        $this->get("/api/v1/payments/stripe/return?status=success&payment={$p->id}&session_id=cs_test_1")->assertRedirect("https://panel.test/dashboard/wallet/payments/{$p->id}");
        $this->assertCreditedOnce($t, $p, 'pi_1');

        // Webhook for the same session: verified signature, no second credit.
        $body = json_encode(['type' => 'checkout.session.completed', 'data' => ['object' => self::stripeSession($p->id, ['metadata' => ['paymentId' => $p->id]])]]);
        $ts = time();
        $sig = 't='.$ts.',v1='.hash_hmac('sha256', "{$ts}.{$body}", 'whsec_test123');
        $this->call('POST', '/api/v1/webhooks/payments/stripe', [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_STRIPE_SIGNATURE' => $sig], $body)->assertOk()->assertJsonPath('outcome', 'succeeded');
        $this->assertCreditedOnce($t, $p, 'pi_1');
    }

    public function test_stripe_webhook_alone_credits_and_a_bad_signature_does_nothing(): void
    {
        $id = $this->stripe($this->superAdmin());
        Http::fake(['api.stripe.com/v1/checkout/sessions' => Http::response(['id' => 'cs_test_1', 'url' => 'https://checkout.stripe.com/x'])]);
        [$t, $p] = $this->checkout($id);
        Http::fake(['api.stripe.com/v1/checkout/sessions/cs_test_1' => Http::response(self::stripeSession($p->id))]);
        $body = json_encode(['type' => 'checkout.session.completed', 'data' => ['object' => self::stripeSession($p->id, ['metadata' => ['paymentId' => $p->id]])]]);
        $this->call('POST', '/api/v1/webhooks/payments/stripe', [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_STRIPE_SIGNATURE' => 't='.time().',v1=forged'], $body)->assertStatus(500);
        $this->assertNotCredited($t, $p);
        $this->assertFalse(StripeGateway::validSignature($body, 't='.(time() - 600).',v1='.hash_hmac('sha256', (time() - 600).".{$body}", 'whsec_test123'), 'whsec_test123'));
        $ts = time();
        $this->call('POST', '/api/v1/webhooks/payments/stripe', [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_STRIPE_SIGNATURE' => "t={$ts},v1=".hash_hmac('sha256', "{$ts}.{$body}", 'whsec_test123')], $body)->assertOk();
        $this->assertCreditedOnce($t, $p, 'pi_1');
    }

    public function test_stripe_unpaid_or_wrong_amount_session_is_not_credited(): void
    {
        $id = $this->stripe($this->superAdmin(), null);
        Http::fake(['api.stripe.com/v1/checkout/sessions' => Http::response(['id' => 'cs_test_1', 'url' => 'https://checkout.stripe.com/x'])]);
        [$t, $p] = $this->checkout($id);
        Http::fake(['api.stripe.com/v1/checkout/sessions/cs_test_1' => Http::sequence()->push(self::stripeSession($p->id, ['payment_status' => 'unpaid']))->push(self::stripeSession($p->id, ['amount_total' => 100]))]);
        $this->get("/api/v1/payments/stripe/return?status=success&payment={$p->id}&session_id=cs_test_1")->assertRedirect("https://panel.test/dashboard/wallet/payments/{$p->id}?result=not_completed");
        $this->get("/api/v1/payments/stripe/return?status=success&payment={$p->id}&session_id=cs_test_1");
        // Someone else's session id is never even looked up.
        $this->get("/api/v1/payments/stripe/return?status=success&payment={$p->id}&session_id=cs_other");
        $this->assertNotCredited($t, $p);
        Http::assertSentCount(2);
    }

    // ─── SSLCommerz (as a payment method) ───

    public function test_sslcommerz_method_uses_its_own_credentials(): void
    {
        $id = $this->addMethod($this->superAdmin(), 'SSLCOMMERZ', ['storeId' => 'methodstore', 'storePassword' => 'method-pass'])->json('data.id');
        Http::fake(['sandbox.sslcommerz.com/gwprocess/v4/api.php' => Http::response(['status' => 'SUCCESS', 'GatewayPageURL' => 'https://sandbox.sslcommerz.com/pay/1', 'sessionkey' => 'SK1'])]);
        [$t, $p, $c] = $this->checkout($id);
        $this->assertSame('https://sandbox.sslcommerz.com/pay/1', $c['url']);
        Http::assertSent(fn (HttpRequest $r) => $r['store_id'] === 'methodstore' && $r['ipn_url'] === "https://panel.test/api/v1/webhooks/payments/sslcommerz?payment={$p->id}");
        Http::fake(['sandbox.sslcommerz.com/validator/*' => Http::response(['status' => 'VALID', 'tran_id' => $p->id, 'amount' => self::TOTAL, 'currency' => 'BDT', 'bank_tran_id' => 'BANK1'])]);
        $this->post("/api/v1/webhooks/payments/sslcommerz?payment={$p->id}", ['tran_id' => $p->id, 'val_id' => 'V1', 'status' => 'VALID'])->assertOk()->assertJsonPath('outcome', 'succeeded');
        $this->assertCreditedOnce($t, $p, 'BANK1');
        Http::assertSent(fn (HttpRequest $r) => str_contains($r->url(), 'store_passwd=method-pass'));
    }

    // ─── EPS ───

    public function test_eps_checkout_and_status_check(): void
    {
        $id = $this->addMethod($this->superAdmin(), 'EPS', ['merchantId' => 'M1', 'storeId' => 'S1', 'username' => 'epsuser', 'password' => 'epspass', 'hashKey' => 'hash-key'])->json('data.id');
        Http::fake([
            'sandboxpgapi.eps.com.bd/v1/Auth/GetToken' => Http::response(['token' => 'EPS-TOKEN']),
            'sandboxpgapi.eps.com.bd/v1/EPSEngine/InitializeEPS' => Http::response(['TransactionId' => 'T1', 'RedirectURL' => 'https://sandboxpg.eps.com.bd/pay/T1']),
        ]);
        [$t, $p, $c] = $this->checkout($id);
        $this->assertSame('https://sandboxpg.eps.com.bd/pay/T1', $c['url']);
        $ref = $p->metadata['gatewayRef'];
        $this->assertMatchesRegularExpression('/^SF\d{16}$/', $ref);
        Http::assertSent(fn (HttpRequest $r) => str_ends_with($r->url(), '/Auth/GetToken') && $r->header('x-hash')[0] === base64_encode(hash_hmac('sha512', 'epsuser', 'hash-key', true)));
        Http::assertSent(fn (HttpRequest $r) => str_ends_with($r->url(), '/InitializeEPS') && $r['merchantTransactionId'] === $ref && $r['totalAmount'] == 1150
            && $r->header('x-hash')[0] === base64_encode(hash_hmac('sha512', $ref, 'hash-key', true)) && $r->hasHeader('Authorization', 'Bearer EPS-TOKEN'));

        Http::fake([
            'sandboxpgapi.eps.com.bd/v1/Auth/GetToken' => Http::response(['token' => 'EPS-TOKEN']),
            'sandboxpgapi.eps.com.bd/v1/EPSEngine/CheckMerchantTransactionStatus*' => Http::response(['Status' => 'Success', 'MerchantTransactionId' => $ref, 'TotalAmount' => '1150.00', 'EPSTransactionId' => 'EPS99']),
        ]);
        // The browser's own MerchantTransactionId is ignored: we check our stored one.
        $this->get("/api/v1/payments/eps/return?status=success&payment={$p->id}&MerchantTransactionId=forged")->assertStatus(303);
        $this->assertCreditedOnce($t, $p, 'EPS99');
        Http::assertSent(fn (HttpRequest $r) => str_contains($r->url(), 'merchantTransactionId='.$ref));
    }

    // ─── bKash ───

    private function bkash(): string
    {
        return $this->addMethod($this->superAdmin(), 'BKASH_PGW', ['username' => 'u', 'password' => 'p', 'appKey' => 'ak', 'appSecret' => 'as'])->json('data.id');
    }

    public function test_bkash_tokenized_checkout_execute_and_retry(): void
    {
        $id = $this->bkash();
        $grant = Http::response(['id_token' => 'BK-TOKEN', 'statusCode' => '0000']);
        Http::fake([
            '*/tokenized/checkout/token/grant' => $grant,
            '*/tokenized/checkout/create' => Http::response(['statusCode' => '0000', 'paymentID' => 'TR0011abc', 'bkashURL' => 'https://sandbox.payment.bkash.com/?paymentId=TR0011abc']),
        ]);
        [$t, $p, $c] = $this->checkout($id);
        $this->assertSame('https://sandbox.payment.bkash.com/?paymentId=TR0011abc', $c['url']);
        Http::assertSent(fn (HttpRequest $r) => str_ends_with($r->url(), '/create') && $r['amount'] === self::TOTAL && $r['mode'] === '0011'
            && $r['callbackURL'] === "https://panel.test/api/v1/payments/bkash/return?payment={$p->id}" && $r->hasHeader('Authorization', 'BK-TOKEN') && $r->hasHeader('X-App-Key', 'ak'));
        Http::assertSent(fn (HttpRequest $r) => str_ends_with($r->url(), '/token/grant') && $r->hasHeader('username', 'u') && $r['app_secret'] === 'as');

        // Forged paymentID → not executed. Then the real one: execute says Completed.
        $this->get("/api/v1/payments/bkash/return?payment={$p->id}&paymentID=TR-other&status=success")->assertStatus(303);
        $this->assertNotCredited($t, $p);
        Http::fake([
            '*/tokenized/checkout/token/grant' => $grant,
            '*/tokenized/checkout/execute' => Http::response(['statusCode' => '0000', 'paymentID' => 'TR0011abc', 'transactionStatus' => 'Completed', 'trxID' => 'BGH1', 'amount' => self::TOTAL, 'currency' => 'BDT']),
        ]);
        $this->get("/api/v1/payments/bkash/return?payment={$p->id}&paymentID=TR0011abc&status=success")->assertRedirect("https://panel.test/dashboard/wallet/payments/{$p->id}");
        $this->assertCreditedOnce($t, $p, 'BGH1');
        // A replayed callback: execute fails (already done), query says Completed → still one credit.
        Http::fake([
            '*/tokenized/checkout/token/grant' => $grant,
            '*/tokenized/checkout/execute' => Http::response(['statusCode' => '2117', 'statusMessage' => 'Payment execution already been called before']),
            '*/tokenized/checkout/payment/status' => Http::response(['paymentID' => 'TR0011abc', 'transactionStatus' => 'Completed', 'trxID' => 'BGH1', 'amount' => self::TOTAL, 'currency' => 'BDT']),
        ]);
        $this->get("/api/v1/payments/bkash/return?payment={$p->id}&paymentID=TR0011abc&status=success")->assertStatus(303);
        $this->assertCreditedOnce($t, $p, 'BGH1');
    }

    public function test_bkash_cancel_and_short_payment_are_not_credited(): void
    {
        $id = $this->bkash();
        Http::fake([
            '*/token/grant' => Http::response(['id_token' => 'T']),
            '*/checkout/create' => Http::response(['statusCode' => '0000', 'paymentID' => 'P1', 'bkashURL' => 'https://bkash/x']),
            '*/checkout/execute' => Http::response(['transactionStatus' => 'Completed', 'paymentID' => 'P1', 'trxID' => 'X', 'amount' => '10.00', 'currency' => 'BDT']),
        ]);
        [$t, $p] = $this->checkout($id);
        $this->get("/api/v1/payments/bkash/return?payment={$p->id}&paymentID=P1&status=cancel")->assertRedirect("https://panel.test/dashboard/wallet/payments/{$p->id}?result=not_completed");
        $this->get("/api/v1/payments/bkash/return?payment={$p->id}&paymentID=P1&status=success")->assertStatus(303); // amount mismatch
        $this->assertNotCredited($t, $p);
    }

    // ─── Nagad ───

    public function test_nagad_encrypted_initialize_complete_and_verify(): void
    {
        $merchant = self::rsaKey();
        openssl_pkey_export($merchant, $merchantPriv, null, self::opensslOptions());
        $merchantPub = openssl_pkey_get_details($merchant)['key'];
        $pg = self::rsaKey();
        $pgPubBare = preg_replace('/-----[^-]+-----|\s+/', '', openssl_pkey_get_details($pg)['key']); // admins may paste the bare base64
        $id = $this->addMethod($this->superAdmin(), 'NAGAD_PGW', ['merchantId' => '683002007104225', 'merchantNumber' => '01711428036', 'pgPublicKey' => $pgPubBare, 'merchantPrivateKey' => $merchantPriv])
            ->assertCreated()->json('data.id');

        $toMerchant = function (array $data) use ($merchantPub) {
            openssl_public_encrypt(json_encode($data), $out, $merchantPub, OPENSSL_PKCS1_PADDING);

            return base64_encode($out);
        };
        $seen = [];
        Http::fake([
            '*/check-out/initialize/683002007104225/*' => function (HttpRequest $r) use ($pg, $merchantPub, $toMerchant, &$seen) {
                openssl_private_decrypt(base64_decode($r['sensitiveData']), $plain, $pg, OPENSSL_PKCS1_PADDING);
                $seen['init'] = json_decode($plain, true);
                $seen['initSigned'] = openssl_verify($plain, base64_decode($r['signature']), $merchantPub, OPENSSL_ALGO_SHA256) === 1;

                return Http::response(['sensitiveData' => $toMerchant(['paymentReferenceId' => 'NAGADREF1', 'challenge' => 'pgchallenge']), 'signature' => 'x']);
            },
            '*/check-out/complete/NAGADREF1' => function (HttpRequest $r) use ($pg, &$seen) {
                openssl_private_decrypt(base64_decode($r['sensitiveData']), $plain, $pg, OPENSSL_PKCS1_PADDING);
                $seen['complete'] = json_decode($plain, true);
                $seen['callback'] = $r['merchantCallbackURL'];

                return Http::response(['status' => 'Success', 'callBackUrl' => 'https://sandbox-ssl.mynagad.com/pay/NAGADREF1']);
            },
        ]);
        [$t, $p, $c] = $this->checkout($id);
        $this->assertSame('https://sandbox-ssl.mynagad.com/pay/NAGADREF1', $c['url']);
        $this->assertTrue($seen['initSigned']);
        $this->assertSame('683002007104225', $seen['init']['merchantId']);
        $this->assertSame(['050', self::TOTAL, 'pgchallenge'], [$seen['complete']['currencyCode'], $seen['complete']['amount'], $seen['complete']['challenge']]);
        $this->assertSame("https://panel.test/api/v1/payments/nagad/return?payment={$p->id}", $seen['callback']);

        Http::fake(['*/verify/payment/NAGADREF1' => Http::response(['status' => 'Success', 'paymentRefId' => 'NAGADREF1', 'amount' => '1150', 'issuerPaymentRefNo' => 'NG777'])]);
        $this->get("/api/v1/payments/nagad/return?payment={$p->id}&payment_ref_id=NAGADREF1&status=Success&status_code=00_0000_000")->assertStatus(303);
        $this->assertCreditedOnce($t, $p, 'NG777');
        $this->assertNotNull(NagadGateway::pem($pgPubBare, 'PUBLIC KEY'));
    }

    /** Key generation needs an openssl.cnf; Windows PHP builds (XAMPP) don't find theirs on their own. */
    private static function opensslOptions(): array
    {
        $cnf = getenv('OPENSSL_CONF') ?: collect([dirname(PHP_BINARY).'/extras/ssl/openssl.cnf', '/etc/ssl/openssl.cnf'])->first(fn ($f) => is_file($f));

        return $cnf ? ['config' => $cnf] : [];
    }

    private static function rsaKey(): \OpenSSLAsymmetricKey
    {
        return openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA] + self::opensslOptions())
            ?: self::fail('Could not generate an RSA key: '.openssl_error_string());
    }

    // ─── aamarPay ───

    public function test_aamarpay_checkout_and_trxcheck(): void
    {
        $id = $this->addMethod($this->superAdmin(), 'AAMARPAY', ['storeId' => 'aamarpaytest', 'signatureKey' => 'sigkey'])->json('data.id');
        Http::fake(['sandbox.aamarpay.com/jsonpost.php' => Http::response(['result' => 'true', 'payment_url' => 'https://sandbox.aamarpay.com/paynow.php?track=1'])]);
        [$t, $p, $c] = $this->checkout($id);
        $this->assertSame('https://sandbox.aamarpay.com/paynow.php?track=1', $c['url']);
        $ref = $p->metadata['gatewayRef'];
        Http::assertSent(fn (HttpRequest $r) => $r['tran_id'] === $ref && $r['amount'] === self::TOTAL && $r['signature_key'] === 'sigkey' && $r['type'] === 'json');
        Http::fake(['sandbox.aamarpay.com/api/v1/trxcheck/*' => Http::response(['pay_status' => 'Successful', 'mer_txnid' => $ref, 'amount' => self::TOTAL, 'currency' => 'BDT', 'pg_txnid' => 'AAM1'])]);
        $this->post("/api/v1/payments/aamarpay/return?status=success&payment={$p->id}", ['pay_status' => 'Successful', 'mer_txnid' => $ref])->assertStatus(303);
        $this->assertCreditedOnce($t, $p, 'AAM1');
    }

    // ─── ShurjoPay ───

    public function test_shurjopay_checkout_and_verification(): void
    {
        $id = $this->addMethod($this->superAdmin(), 'SHURJOPAY', ['username' => 'sp_sandbox', 'password' => 'pyyk97hu&6u6', 'orderPrefix' => 'SFB'])->json('data.id');
        $token = Http::response(['token' => 'SP-TOKEN', 'token_type' => 'Bearer', 'store_id' => 1, 'execute_url' => 'https://sandbox.shurjopayment.com/api/secret-pay', 'sp_code' => '200']);
        Http::fake([
            'sandbox.shurjopayment.com/api/get_token' => $token,
            'sandbox.shurjopayment.com/api/secret-pay' => Http::response(['checkout_url' => 'https://sandbox.securepay.shurjopayment.com/spaycheckout/?token=1', 'sp_order_id' => 'SFB6a1b2c']),
        ]);
        [$t, $p, $c] = $this->checkout($id);
        $this->assertSame('SFB6a1b2c', $p->metadata['gatewayRef']);
        Http::assertSent(fn (HttpRequest $r) => str_ends_with($r->url(), '/secret-pay') && $r['prefix'] === 'SFB' && str_starts_with($r['order_id'], 'SFB') && $r['amount'] === self::TOTAL);
        Http::fake([
            'sandbox.shurjopayment.com/api/get_token' => $token,
            'sandbox.shurjopayment.com/api/verification' => Http::response([['sp_code' => 1000, 'order_id' => 'SFB6a1b2c', 'amount' => self::TOTAL, 'currency' => 'BDT', 'bank_trx_id' => 'SPBANK']]),
        ]);
        $this->get("/api/v1/payments/shurjopay/return?status=success&payment={$p->id}&order_id=SFB6a1b2c")->assertStatus(303);
        $this->assertCreditedOnce($t, $p, 'SPBANK');
    }

    public function test_a_gateway_that_cannot_start_fails_the_payment_cleanly(): void
    {
        $id = $this->addMethod($this->superAdmin(), 'AAMARPAY', ['storeId' => 's', 'signatureKey' => 'k'])->json('data.id');
        Http::fake(['*' => Http::response(['result' => 'false', 'error' => 'Invalid store'], 200)]);
        $t = $this->tenant('0');
        $this->postJson('/api/v1/app/payments', ['amount' => 1000, 'provider' => "gw:{$id}"], $t['headers'])->assertStatus(402);
        $this->assertSame('FAILED', Payment::query()->firstOrFail()->status->value);
    }
}
