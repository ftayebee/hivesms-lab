<?php

namespace Tests\Feature;

use App\Mail\TransactionalMail;
use App\Models\Message;
use App\Models\Organization;
use App\Models\PaymentMethod;
use App\Models\SenderId;
use App\Models\WalletTransaction;
use App\Models\WhiteLabel;
use App\Services\Messaging\DeliveryService;
use App\Services\Platform\SettingsService;
use App\Services\WhiteLabel\WhiteLabelService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Tests\Concerns\BuildsTenants;
use Tests\TestCase;

/**
 * White-label resellers (docs/26): apply with a visible quote, staff approval charges the fees,
 * the brand serves its domain, customers who sign up there pay the reseller's prices while the
 * reseller pays ours per message, and monthly fees suspend an unpaid brand.
 */
class WhiteLabelTest extends TestCase
{
    use BuildsTenants;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        config(['smsflow.features.white_label' => true]);
        Mail::fake();
        app(SettingsService::class)->set('white_label.fees', ['setupFee' => '5000', 'monthlyFee' => '1000', 'domainFee' => '1500']);
    }

    /** @return array<string, mixed> */
    private function application(array $over = []): array
    {
        return $over + [
            'brandName' => 'Acme SMS', 'domain' => 'https://www.SMS.Acme-Example.com/login', 'domainOption' => 'PURCHASE',
            'primaryColor' => '#0F766E', 'supportEmail' => 'help@acme-example.com', 'supportPhone' => '01700000000',
            'paymentInstructions' => 'bKash 017XXXXXXXX, then message us.',
            'customerMaskingRate' => '0.80', 'customerNonMaskingRate' => '0.50',
        ];
    }

    /** A live reseller with the given wallet balance after approval. */
    private function liveReseller(string $balanceAfterApproval = '100'): array
    {
        $reseller = $this->tenant((string) (7500 + (float) $balanceAfterApproval));
        $this->postJson('/api/v1/app/white-label', $this->application(), $reseller['headers'])->assertCreated();
        $id = WhiteLabel::query()->where('organizationId', $reseller['org']->id)->value('id');
        $this->postJson("/api/v1/admin/white-labels/{$id}/approve", [], $this->staff('SUPER_ADMIN'))->assertOk();

        return $reseller + ['whiteLabelId' => $id];
    }

    private function registerOn(string $host, string $email = 'karim@example.com', string $phone = '01812345678'): array
    {
        $res = $this->postJson('/api/v1/auth/register', [
            'name' => 'Karim Mia', 'company' => 'Karim Store', 'email' => $email, 'phone' => $phone,
            'password' => 'StrongPass2026', 'confirmPassword' => 'StrongPass2026', 'acceptTerms' => true, 'brandHost' => $host,
        ])->assertCreated();

        return ['orgId' => $res->json('data.organizationId'), 'headers' => ['Authorization' => 'Bearer '.$res->json('data.token')]];
    }

    public function test_applicant_sees_the_cost_and_approval_charges_it_and_puts_the_brand_live(): void
    {
        $reseller = $this->tenant('8000');
        $this->getJson('/api/v1/app/white-label', $reseller['headers'])->assertOk()
            ->assertJsonPath('data.eligible', true)
            ->assertJsonPath('data.whiteLabel', null)
            ->assertJsonPath('data.quotes.OWNED.dueOnApproval', '6000.00')
            ->assertJsonPath('data.quotes.PURCHASE.dueOnApproval', '7500.00')
            ->assertJsonPath('data.wholesale.nonMaskingRate', '0.4000');

        $this->postJson('/api/v1/app/white-label', $this->application(), $reseller['headers'])->assertCreated()
            ->assertJsonPath('data.status', 'PENDING')
            ->assertJsonPath('data.domain', 'sms.acme-example.com')
            ->assertJsonPath('data.primaryColor', '#0f766e')
            ->assertJsonPath('data.domainFee', '1500.00');
        $this->postJson('/api/v1/app/white-label', $this->application(), $reseller['headers'])->assertStatus(409);

        // Not live before approval.
        $this->getJson('/api/v1/public/brand?host=sms.acme-example.com')->assertOk()->assertJsonPath('data', null);
        $this->getJson('/api/v1/internal/tls-allowed?domain=sms.acme-example.com')->assertNotFound();

        $id = WhiteLabel::query()->value('id');
        $this->postJson("/api/v1/admin/white-labels/{$id}/approve", [], $this->staff('ADMIN'))->assertStatus(403);
        $this->postJson("/api/v1/admin/white-labels/{$id}/approve", ['note' => 'DNS checked'], $this->staff('SUPER_ADMIN'))->assertOk()
            ->assertJsonPath('data.status', 'APPROVED');

        $this->assertSame('500.0000', Organization::query()->find($reseller['org']->id)->wallet->balance);
        $this->assertSame('7500.0000', (string) WalletTransaction::query()->where('reason', 'WHITELABEL_FEE')->value('amount'));
        $this->getJson('/api/v1/public/brand?host=www.sms.acme-example.com:443')->assertOk()
            ->assertJsonPath('data.brandName', 'Acme SMS')
            ->assertJsonPath('data.supportEmail', 'help@acme-example.com');
        // Caddy may now issue a certificate for it, and for nothing else.
        $this->getJson('/api/v1/internal/tls-allowed?domain=sms.acme-example.com')->assertOk();
        $this->getJson('/api/v1/internal/tls-allowed?domain=evil-example.com')->assertNotFound();
    }

    public function test_approval_fails_without_enough_balance_and_nothing_is_charged(): void
    {
        $reseller = $this->tenant('100');
        $this->postJson('/api/v1/app/white-label', $this->application(), $reseller['headers'])->assertCreated();
        $id = WhiteLabel::query()->value('id');
        $this->postJson("/api/v1/admin/white-labels/{$id}/approve", [], $this->staff('SUPER_ADMIN'))->assertStatus(402);
        $this->assertSame('PENDING', WhiteLabel::query()->value('status'));
        $this->assertSame(0, WalletTransaction::query()->where('reason', 'WHITELABEL_FEE')->count());
    }

    public function test_applying_again_after_a_cancel_or_rejection_is_a_new_request(): void
    {
        $a = $this->tenant('0');
        $this->postJson('/api/v1/app/white-label', $this->application(), $a['headers'])->assertCreated();
        $id = WhiteLabel::query()->value('id');
        $firstSubmitted = WhiteLabel::query()->value('createdAt');

        $this->travel(3)->hours();
        $this->postJson("/api/v1/admin/white-labels/{$id}/reject", ['note' => 'Domain not pointed yet'], $this->staff('SUPER_ADMIN'))->assertOk();
        $this->postJson('/api/v1/app/white-label', $this->application(['brandName' => 'Acme Two', 'supportPhone' => '']), $a['headers'])->assertCreated()
            ->assertJsonPath('data.status', 'PENDING')
            ->assertJsonPath('data.brandName', 'Acme Two')
            ->assertJsonPath('data.supportPhone', null)
            ->assertJsonPath('data.reviewNote', null);
        $wl = WhiteLabel::query()->findOrFail($id);
        $this->assertTrue($wl->createdAt->greaterThan($firstSubmitted), 'the new request shows the time it was submitted');
        $this->assertNull($wl->reviewedAt);

        $this->travel(1)->hours();
        $this->postJson('/api/v1/app/white-label/cancel', [], $a['headers'])->assertOk();
        $cancelledAt = WhiteLabel::query()->findOrFail($id)->createdAt;
        $this->travel(1)->hours();
        $this->postJson('/api/v1/app/white-label', $this->application(), $a['headers'])->assertCreated();
        $this->assertTrue(WhiteLabel::query()->findOrFail($id)->createdAt->greaterThan($cancelledAt));
    }

    public function test_emails_to_reseller_customers_carry_the_reseller_brand_and_domain_only(): void
    {
        config(['smsflow.frontend_url' => 'https://smsflow.bd', 'smsflow.site.name' => 'SMSFLOW BD']);
        $this->liveReseller();
        Mail::fake(); // only the customer's own emails from here
        $this->registerOn('sms.acme-example.com');

        $sent = Mail::queued(TransactionalMail::class);
        $this->assertNotEmpty($sent);
        foreach ($sent as $mail) {
            $body = $mail->htmlBody.$mail->plain.$mail->mailSubject;
            $this->assertStringNotContainsString('SMSFLOW', $body, $mail->tag);
            $this->assertStringNotContainsString('smsflow.bd', $body, $mail->tag);
            $this->assertSame('Acme SMS', $mail->fromName);
            $this->assertSame('help@acme-example.com', $mail->replyToAddress);
        }
        $verify = $sent->first(fn ($m) => $m->tag === 'verify-email');
        $this->assertStringContainsString('https://sms.acme-example.com/verify-email?token=', $verify->htmlBody);

        // Our own customers keep our brand.
        Mail::fake();
        $this->registerOn('smsflow.bd', 'own@example.com', '01812345679');
        $own = Mail::queued(TransactionalMail::class)->first(fn ($m) => $m->tag === 'verify-email');
        $this->assertNull($own->fromName);
        $this->assertStringContainsString('https://smsflow.bd/verify-email?token=', $own->htmlBody);
    }

    public function test_prices_below_our_price_platform_domains_and_taken_domains_are_refused(): void
    {
        $a = $this->tenant('0');
        $this->postJson('/api/v1/app/white-label', $this->application(['customerNonMaskingRate' => '0.30']), $a['headers'])
            ->assertStatus(422)->assertJsonPath('error.details.field', 'customerNonMaskingRate');
        $this->postJson('/api/v1/app/white-label', $this->application(['domain' => 'app.localhost.com']), $a['headers'])->assertCreated();

        $b = $this->tenant('0');
        $this->postJson('/api/v1/app/white-label', $this->application(['domain' => 'app.localhost.com']), $b['headers'])->assertStatus(409);
        $this->postJson('/api/v1/app/white-label', $this->application(['domain' => 'not a domain']), $b['headers'])->assertStatus(422);
    }

    public function test_resellers_share_any_of_their_sender_ids_with_any_of_their_customers(): void
    {
        $reseller = $this->liveReseller('100');
        $karim = $this->registerOn('sms.acme-example.com');
        $rahim = $this->registerOn('sms.acme-example.com', 'rahim@example.com', '01812345679');
        $mk = fn (string $org, string $value, string $status) => SenderId::query()->forceCreate(['organizationId' => $org, 'value' => $value, 'type' => 'NON_MASKING', 'status' => $status, 'purpose' => 'x', 'documents' => []]);
        $a = $mk($reseller['org']->id, '8809617641891', 'APPROVED');
        $b = $mk($reseller['org']->id, '8809617641892', 'APPROVED');
        $pending = $mk($reseller['org']->id, '8809617641893', 'PENDING');
        $this->getJson('/api/v1/app/white-label/sender-ids', $reseller['headers'])->assertOk()->assertJsonCount(2, 'data');

        // Both IDs to Karim, one of them to Rahim too.
        $share = fn (array $c, array $ids) => $this->putJson("/api/v1/app/white-label/customers/{$c['orgId']}/sender-ids", ['senderIds' => $ids], $reseller['headers']);
        $share($karim, [$a->id, $b->id])->assertOk()->assertJsonPath('data.shared', ['8809617641891', '8809617641892']);
        $share($rahim, [$b->id])->assertOk();
        $share($karim, [$pending->id])->assertStatus(422);
        $this->assertSame(1, SenderId::query()->where('organizationId', $karim['orgId'])->where('status', 'APPROVED')->where('isDefault', true)->count());
        $listed = collect($this->getJson('/api/v1/app/white-label/customers', $reseller['headers'])->assertOk()->json('data'))->keyBy('id');
        $this->assertEqualsCanonicalizing([$a->id, $b->id], $listed[$karim['orgId']]['sharedSenderIds']);
        $this->assertSame([$b->id], $listed[$rahim['orgId']]['sharedSenderIds']);

        // A customer cannot share, and another reseller cannot reach these customers.
        $share = fn (array $c, array $ids, array $headers) => $this->putJson("/api/v1/app/white-label/customers/{$c['orgId']}/sender-ids", ['senderIds' => $ids], $headers);
        $share($rahim, [$b->id], $karim['headers'])->assertStatus(404);
        $share($rahim, [], $this->tenant()['headers'])->assertStatus(404);

        // Karim sends with the second one.
        $karimOrg = Organization::query()->find($karim['orgId']);
        $this->postJson('/api/v1/app/white-label/customers/'.$karim['orgId'].'/balance', ['direction' => 'CREDIT', 'amount' => '20'], $reseller['headers'])->assertOk();
        $key = $this->apiKey($karimOrg);
        $this->postJson('/api/v1/sms/send', ['to' => '01712345678', 'message' => 'hi', 'sender_id' => '8809617641892'], $key['headers'])->assertStatus(202);

        // Taking one away suspends it for Karim only.
        $share($karim, [$a->id], $reseller['headers'])->assertOk()->assertJsonPath('data.removed', ['8809617641892']);
        $this->postJson('/api/v1/sms/send', ['to' => '01712345678', 'message' => 'hi', 'sender_id' => '8809617641892'], $key['headers'])->assertStatus(422)->assertJsonPath('error.code', 'SENDER_ID_NOT_APPROVED');
        $this->assertSame('APPROVED', SenderId::query()->where('organizationId', $rahim['orgId'])->where('value', '8809617641892')->value('status')->value);
        $this->assertTrue((bool) SenderId::query()->where('organizationId', $karim['orgId'])->where('value', '8809617641891')->value('isDefault'));

        // When the reseller loses a sender ID, every customer it was shared with loses it too.
        $b->refresh()->forceFill(['status' => 'SUSPENDED'])->save();
        $this->assertSame('SUSPENDED', SenderId::query()->where('organizationId', $rahim['orgId'])->where('value', '8809617641892')->value('status')->value);
        $this->assertSame('APPROVED', SenderId::query()->where('organizationId', $karim['orgId'])->where('value', '8809617641891')->value('status')->value);
    }

    public function test_reseller_customers_pay_reseller_prices_and_the_reseller_pays_ours(): void
    {
        $reseller = $this->liveReseller('100');
        $customer = $this->registerOn('sms.acme-example.com');
        $this->assertSame($reseller['org']->id, Organization::query()->find($customer['orgId'])->resellerId);

        // The customer's balance comes from the reseller, not from our payment methods.
        $this->getJson('/api/v1/app/white-label', $customer['headers'])->assertOk()
            ->assertJsonPath('data.eligible', false)
            ->assertJsonPath('data.reseller.brandName', 'Acme SMS');
        $this->postJson('/api/v1/app/white-label', $this->application(['domain' => 'other-example.com']), $customer['headers'])->assertStatus(403);
        $this->postJson("/api/v1/app/white-label/customers/{$customer['orgId']}/balance", ['direction' => 'CREDIT', 'amount' => '20', 'note' => 'Cash'], $reseller['headers'])
            ->assertOk()->assertJsonPath('data.balance', '20.0000');
        $this->getJson('/api/v1/app/white-label/customers', $reseller['headers'])->assertOk()->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.balance', '20.0000');

        $org = Organization::query()->find($customer['orgId']);
        $key = $this->apiKey($org);
        $this->postJson('/api/v1/sms/send', ['to' => '01712345678', 'message' => 'hello'], $key['headers'])->assertStatus(202);

        $this->assertSame('19.5000', $org->wallet()->value('balance'));
        $this->assertSame('99.6000', Organization::query()->find($reseller['org']->id)->wallet->balance);
        $msg = Message::query()->where('organizationId', $org->id)->firstOrFail();
        $this->assertSame('0.4000', (string) $msg->wholesaleCost);

        // Our finance counts the reseller's wholesale charge once, not the customer's price on top,
        // and the reseller's fees as revenue; the customer's wallet is the reseller's business.
        $usage = $this->getJson('/api/v1/admin/finance/summary?range=today', $this->staff('SUPER_ADMIN'))->assertOk()->json('data');
        $this->assertSame('0.40', $usage['usage']['smsCharges']);
        $this->assertSame('7500.00', $usage['usage']['whiteLabelFees']);
        $this->assertSame('99.60', $usage['liability']['balance']);

        // A failed message refunds both: the customer their price, the reseller ours.
        app(DeliveryService::class)->apply(['messageId' => $msg->id, 'status' => 'FAILED', 'source' => 'PROVIDER', 'dedupeKey' => (string) Str::uuid()]);
        $this->assertSame('20.0000', $org->wallet()->value('balance'));
        $this->assertSame('100.0000', Organization::query()->find($reseller['org']->id)->wallet->balance);
    }

    public function test_a_reseller_without_balance_pauses_their_customers_sends_entirely(): void
    {
        $reseller = $this->liveReseller('0');
        $customer = $this->registerOn('sms.acme-example.com');
        $org = Organization::query()->find($customer['orgId']);
        $this->postJson("/api/v1/app/white-label/customers/{$org->id}/balance", ['direction' => 'CREDIT', 'amount' => '20'], $reseller['headers'])->assertOk();

        $this->postJson('/api/v1/sms/send', ['to' => '01712345678', 'message' => 'hello'], $this->apiKey($org)['headers'])->assertStatus(503)
            ->assertJsonPath('error.code', 'SERVICE_UNAVAILABLE');
        $this->assertSame('20.0000', $org->wallet()->value('balance'));
        $this->assertSame(0, Message::query()->where('organizationId', $org->id)->count());
    }

    public function test_sign_ups_elsewhere_stay_our_customers_and_resellers_only_touch_their_own(): void
    {
        $reseller = $this->liveReseller();
        $ours = $this->registerOn('app.example.org');
        $this->assertNull(Organization::query()->find($ours['orgId'])->resellerId);
        $this->postJson("/api/v1/app/white-label/customers/{$ours['orgId']}/balance", ['direction' => 'CREDIT', 'amount' => '20'], $reseller['headers'])->assertNotFound();
    }

    public function test_unpaid_monthly_fee_suspends_the_brand_until_the_reseller_pays(): void
    {
        $reseller = $this->liveReseller('500');
        WhiteLabel::query()->update(['paidUntil' => now()->subMinute()]);
        Organization::query()->find($reseller['org']->id)->wallet()->update(['balance' => '200']);

        $this->assertSame(['charged' => 0, 'suspended' => 1], app(WhiteLabelService::class)->billDue());
        $this->getJson('/api/v1/public/brand?host=sms.acme-example.com')->assertJsonPath('data', null);
        $this->postJson('/api/v1/app/white-label/reactivate', [], $reseller['headers'])->assertStatus(402);

        Organization::query()->find($reseller['org']->id)->wallet()->update(['balance' => '1200']);
        $this->postJson('/api/v1/app/white-label/reactivate', [], $reseller['headers'])->assertOk()->assertJsonPath('data.status', 'APPROVED');
        $this->assertSame('200.0000', Organization::query()->find($reseller['org']->id)->wallet->balance);
        // A repeated click does not charge a second month.
        $this->postJson('/api/v1/app/white-label/reactivate', [], $reseller['headers'])->assertStatus(409);
        $this->assertSame('200.0000', Organization::query()->find($reseller['org']->id)->wallet->balance);
        $this->assertSame(['charged' => 0, 'suspended' => 0], app(WhiteLabelService::class)->billDue());
    }

    public function test_reseller_customers_cannot_use_our_payment_methods(): void
    {
        $this->liveReseller();
        $customer = $this->registerOn('sms.acme-example.com');
        $this->postJson('/api/v1/app/payments', ['amount' => '500', 'provider' => 'mock'], $customer['headers'])->assertStatus(403)
            ->assertJsonPath('error.message', 'Your balance is managed by Acme SMS. Contact them to add balance.');

        // Our manual receiving accounts are not even shown to them; our own customers still see them.
        config(['smsflow.features.manual_topups' => true]);
        $method = PaymentMethod::query()->forceCreate(['type' => 'BKASH', 'displayName' => 'Our bKash', 'accountNumber' => '01700000000', 'minAmount' => 500, 'maxAmount' => 50000]);
        $this->getJson('/api/v1/app/payment-methods', $customer['headers'])->assertOk()->assertJsonCount(0, 'data.methods');
        $this->getJson("/api/v1/app/payment-methods/{$method->id}/qr", $customer['headers'])->assertNotFound();
        $this->getJson('/api/v1/app/payment-methods', $this->tenant()['headers'])->assertOk()->assertJsonCount(1, 'data.methods');
    }

    public function test_everything_is_off_without_the_feature_switch(): void
    {
        config(['smsflow.features.white_label' => false]);
        $t = $this->tenant();
        $this->getJson('/api/v1/app/white-label', $t['headers'])->assertStatus(403)->assertJsonPath('error.code', 'FEATURE_DISABLED');
        $this->getJson('/api/v1/public/brand?host=sms.acme-example.com')->assertOk()->assertJsonPath('data', null);
    }
}
