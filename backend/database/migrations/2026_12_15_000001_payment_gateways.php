<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Online payment gateways as payment methods (docs/26): Stripe, SSLCommerz, EPS, bKash and Nagad
 * payment gateways, aamarPay and ShurjoPay sit next to the manual receiving accounts. Each gateway
 * keeps its non-secret settings in `gatewayConfig` (JSON) and its keys/passwords in `credentials`
 * (AES-256-GCM, never returned by the API); `sandbox` picks the gateway's test environment.
 * Gateways have no receiving number, so accountNumber becomes nullable. Additive and re-runnable.
 */
return new class extends Migration
{
    private const MANUAL = "'BKASH','NAGAD','ROCKET','BANK','OTHER'";

    private const GATEWAYS = "'STRIPE','SSLCOMMERZ','EPS','BKASH_PGW','NAGAD_PGW','AAMARPAY','SHURJOPAY'";

    public function up(): void
    {
        DB::statement('ALTER TABLE `payment_methods` MODIFY `type` ENUM('.self::MANUAL.','.self::GATEWAYS.') NOT NULL, MODIFY `accountNumber` VARCHAR(64) NULL');
        if (! Schema::hasColumn('payment_methods', 'credentials')) {
            DB::statement('ALTER TABLE `payment_methods` ADD COLUMN `credentials` TEXT NULL AFTER `routingNumber`, ADD COLUMN `gatewayConfig` JSON NULL AFTER `credentials`, ADD COLUMN `sandbox` BOOLEAN NOT NULL DEFAULT true AFTER `gatewayConfig`');
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('payment_methods', 'credentials')) {
            DB::statement('UPDATE `payment_methods` SET `deletedAt` = COALESCE(`deletedAt`, NOW(3)), `active` = false, `type` = \'OTHER\', `accountNumber` = COALESCE(`accountNumber`, \'-\') WHERE `credentials` IS NOT NULL OR `accountNumber` IS NULL');
            DB::statement('ALTER TABLE `payment_methods` DROP COLUMN `credentials`, DROP COLUMN `gatewayConfig`, DROP COLUMN `sandbox`');
        }
        DB::statement('ALTER TABLE `payment_methods` MODIFY `type` ENUM('.self::MANUAL.') NOT NULL, MODIFY `accountNumber` VARCHAR(64) NOT NULL');
    }
};
