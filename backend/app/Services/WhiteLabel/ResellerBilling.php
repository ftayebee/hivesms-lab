<?php

namespace App\Services\WhiteLabel;

use App\Exceptions\AppException;
use App\Models\Organization;
use App\Services\Sms\SmsCostCalculator;
use App\Services\Wallet\WalletService;
use App\Support\ErrorCode;
use App\Support\Money;

/**
 * Wholesale billing of white-label resellers (docs/26-white-label.md §Billing).
 *
 * A reseller's customer is charged the reseller's price from their own wallet, as usual. In the
 * same transaction the reseller's wallet is charged OUR price (the reseller's own plan) for the
 * same messages. Each message row records that wholesale cost so a refund to the customer refunds
 * the reseller too. If the reseller's wallet cannot cover it, the whole send rolls back.
 *
 * Lock order is always customer wallet → reseller wallet (a reseller sending for themself only
 * locks their own), so two sends can never wait on each other in a cycle.
 */
class ResellerBilling
{
    /** @var array<string, ?string> organizationId => resellerId, per request */
    private array $resellers = [];

    public function __construct(private readonly WalletService $wallet, private readonly SmsCostCalculator $pricing) {}

    public function resellerOf(string $organizationId): ?string
    {
        if (! array_key_exists($organizationId, $this->resellers)) {
            $this->resellers[$organizationId] = Organization::query()->whereKey($organizationId)->value('resellerId');
        }

        return $this->resellers[$organizationId];
    }

    /**
     * Charge the reseller (if any) for message rows about to be inserted; sets `wholesaleCost` on
     * every row. Call inside the caller's transaction, after the customer's own debit.
     *
     * @param  list<array<string, mixed>>  $rows  message rows with smsType, senderType, segments
     */
    public function charge(string $organizationId, array &$rows, string $referenceType, string $referenceId, string $description, ?string $createdById = null): void
    {
        $resellerId = $this->resellerOf($organizationId);
        if (! $resellerId || ! $rows) {
            return;
        }
        $plan = $this->pricing->planFor($resellerId);
        $total = '0';
        foreach ($rows as &$row) {
            $rate = SmsCostCalculator::rateFor($plan, (string) $row['smsType'], (string) $row['senderType']);
            $row['wholesaleCost'] = SmsCostCalculator::messageCost((int) $row['segments'], 1, $rate);
            $total = Money::add($total, $row['wholesaleCost']);
        }
        unset($row);
        if (! Money::isPositive($total)) {
            return;
        }

        $this->wallet->lock($resellerId);
        try {
            $this->wallet->debit([
                'organizationId' => $resellerId,
                'amount' => $total,
                'reason' => 'SMS_CHARGE',
                'description' => 'Customer SMS: '.$description.' ('.Organization::query()->whereKey($organizationId)->value('name').')',
                'referenceType' => "reseller:{$referenceType}",
                'referenceId' => $referenceId,
                'createdById' => $createdById,
            ]);
        } catch (AppException $e) {
            if ($e->errorCode !== ErrorCode::INSUFFICIENT_BALANCE) {
                throw $e;
            }
            // The customer must not learn about the reseller's wallet; the reseller sees it on their dashboard.
            throw new AppException(ErrorCode::SERVICE_UNAVAILABLE, 'Sending is paused on this account right now. Please contact your SMS provider.', ['reason' => 'RESELLER_BALANCE']);
        }
    }

    /** Refund the reseller's wholesale charge for one message. Call inside the refund's transaction. */
    public function refund(string $organizationId, string $messageId, ?string $wholesaleCost, string $to): void
    {
        $resellerId = $this->resellerOf($organizationId);
        if (! $resellerId || $wholesaleCost === null || ! Money::isPositive($wholesaleCost)) {
            return;
        }
        $this->wallet->credit([
            'organizationId' => $resellerId,
            'amount' => $wholesaleCost,
            'reason' => 'REFUND',
            'description' => "Refund: customer message to {$to}",
            'referenceType' => 'reseller:message',
            'referenceId' => $messageId,
        ]);
    }
}
