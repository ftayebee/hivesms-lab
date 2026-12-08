<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * White-label resellers (docs/26-white-label.md).
 *
 * Additive only, and every step checks first so an interrupted run can simply be re-run:
 *  - `white_labels`: one request/brand per reseller organization (domain, branding, the reseller's
 *    own customer prices, the fees quoted when they applied, billing state);
 *  - organizations.resellerId: the reseller a customer signed up under (NULL = our own customer);
 *  - messages.wholesaleCost: what the reseller was charged for that message, so a refund to their
 *    customer refunds the reseller too;
 *  - WHITELABEL_FEE appended to wallet_transactions.reason (metadata-only in MySQL 8 / MariaDB 10.4).
 */
return new class extends Migration
{
    private function columnType(string $table, string $column): string
    {
        return (string) DB::selectOne('SELECT COLUMN_TYPE AS t FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?', [$table, $column])?->t;
    }

    public function up(): void
    {
        if (! str_contains($this->columnType('wallet_transactions', 'reason'), "'WHITELABEL_FEE'")) {
            DB::statement("ALTER TABLE `wallet_transactions` MODIFY `reason` ENUM('TOPUP', 'BONUS', 'SMS_CHARGE', 'REFUND', 'ADJUSTMENT', 'SENDER_ID_FEE', 'WHITELABEL_FEE') NOT NULL");
        }

        if (! Schema::hasColumn('organizations', 'resellerId')) {
            DB::statement('ALTER TABLE `organizations` ADD COLUMN `resellerId` CHAR(36) NULL, ADD INDEX `organizations_resellerId_idx`(`resellerId`)');
        }

        if (! Schema::hasColumn('messages', 'wholesaleCost')) {
            DB::statement('ALTER TABLE `messages` ADD COLUMN `wholesaleCost` DECIMAL(14, 4) NULL');
        }

        if (! Schema::hasTable('white_labels')) {
            DB::statement("CREATE TABLE `white_labels` (
                `id` CHAR(36) NOT NULL,
                `organizationId` CHAR(36) NOT NULL,
                `status` ENUM('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
                `brandName` VARCHAR(80) NOT NULL,
                `domain` VARCHAR(253) NOT NULL,
                `domainOption` ENUM('OWNED', 'PURCHASE') NOT NULL,
                `primaryColor` CHAR(7) NULL,
                `logoPath` VARCHAR(500) NULL,
                `logoContentType` VARCHAR(100) NULL,
                `supportEmail` VARCHAR(254) NULL,
                `supportPhone` VARCHAR(40) NULL,
                `paymentInstructions` TEXT NULL,
                `customerMaskingRate` DECIMAL(14, 4) NOT NULL,
                `customerNonMaskingRate` DECIMAL(14, 4) NOT NULL,
                `setupFee` DECIMAL(14, 2) NOT NULL DEFAULT 0,
                `domainFee` DECIMAL(14, 2) NOT NULL DEFAULT 0,
                `monthlyFee` DECIMAL(14, 2) NOT NULL DEFAULT 0,
                `paidUntil` DATETIME(3) NULL,
                `suspendedBy` ENUM('BILLING', 'STAFF') NULL,
                `note` VARCHAR(1000) NULL,
                `reviewNote` VARCHAR(1000) NULL,
                `reviewedById` CHAR(36) NULL,
                `reviewedAt` DATETIME(3) NULL,
                `approvedAt` DATETIME(3) NULL,
                `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
                `updatedAt` DATETIME(3) NOT NULL,
                UNIQUE INDEX `white_labels_organizationId_key`(`organizationId`),
                INDEX `white_labels_domain_idx`(`domain`),
                INDEX `white_labels_status_idx`(`status`),
                PRIMARY KEY (`id`)
            ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
        }
    }

    public function down(): void
    {
        if ((int) DB::scalar('SELECT COUNT(*) FROM organizations WHERE resellerId IS NOT NULL') > 0) {
            throw new RuntimeException('Reseller customers exist (organizations.resellerId); detach them before rolling back this migration.');
        }
        if ((int) DB::scalar("SELECT COUNT(*) FROM wallet_transactions WHERE reason = 'WHITELABEL_FEE'") > 0) {
            throw new RuntimeException('White-label fees are in the ledger; they cannot be rolled back.');
        }
        Schema::dropIfExists('white_labels');
        DB::statement('ALTER TABLE `messages` DROP COLUMN `wholesaleCost`');
        DB::statement('ALTER TABLE `organizations` DROP INDEX `organizations_resellerId_idx`, DROP COLUMN `resellerId`');
        DB::statement("ALTER TABLE `wallet_transactions` MODIFY `reason` ENUM('TOPUP', 'BONUS', 'SMS_CHARGE', 'REFUND', 'ADJUSTMENT', 'SENDER_ID_FEE') NOT NULL");
    }
};
