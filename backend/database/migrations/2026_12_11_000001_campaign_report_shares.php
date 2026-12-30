<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Live report links: a customer can share a read-only, live report of one campaign with anyone
 * holding the link (phone numbers partly hidden). campaigns.shareToken is the secret in the link;
 * clearing it revokes the link. Additive and re-runnable.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('campaigns', 'shareToken')) {
            DB::statement('ALTER TABLE `campaigns` ADD COLUMN `shareToken` VARCHAR(64) NULL, ADD COLUMN `shareCreatedAt` DATETIME(3) NULL, ADD UNIQUE INDEX `campaigns_shareToken_key`(`shareToken`)');
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('campaigns', 'shareToken')) {
            DB::statement('ALTER TABLE `campaigns` DROP INDEX `campaigns_shareToken_key`, DROP COLUMN `shareToken`, DROP COLUMN `shareCreatedAt`');
        }
    }
};
