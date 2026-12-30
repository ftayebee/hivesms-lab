<?php

namespace App\Services\Payment\Gateways;

use App\Services\Payment\Providers\SslCommerzProvider;

/** SSLCommerz configured as a payment method: the existing adapter with this method's credentials. */
class SslCommerzGateway extends AbstractGateway
{
    private function inner(): SslCommerzProvider
    {
        return new SslCommerzProvider($this->setting('storeId'), $this->setting('storePassword'), ! $this->sandbox);
    }

    public function createCheckout(array $req): array
    {
        return $this->inner()->createCheckout($req);
    }

    public function handleCallback(array $query, array $form, array $context = []): ?array
    {
        $paymentId = self::paymentId($context, $query);
        if (! isset($form['tran_id']) && ($b = self::browserOutcome($query, $paymentId))) {
            return $b;
        }
        $r = $this->inner()->handleCallback($query, $form, $context);
        if ($r && $r['paymentId'] !== $paymentId) {
            return ['paymentId' => $paymentId, 'outcome' => 'failed', 'reason' => 'Transaction belongs to another payment'];
        }

        return $r;
    }
}
