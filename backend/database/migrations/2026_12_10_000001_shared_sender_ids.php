<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Resellers share their approved sender IDs with their own customers (docs/26-white-label.md).
 * sender_ids.sharedFromId points at the reseller's sender_ids row the customer's row was shared
 * from; when that row stops being approved, the shared rows are suspended. Additive and re-runnable.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('sender_ids', 'sharedFromId')) {
            DB::statement('ALTER TABLE `sender_ids` ADD COLUMN `sharedFromId` CHAR(36) NULL, ADD INDEX `sender_ids_sharedFromId_idx`(`sharedFromId`)');
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('sender_ids', 'sharedFromId')) {
            DB::statement('ALTER TABLE `sender_ids` DROP INDEX `sender_ids_sharedFromId_idx`, DROP COLUMN `sharedFromId`');
        }
    }
};
