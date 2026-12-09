<?php

namespace Tests\Feature;

use App\Mail\EmailTemplates;
use Tests\TestCase;

class CampaignCompletedEmailTest extends TestCase
{
    public function test_skipped_rows_are_listed_apart_from_recipients(): void
    {
        $mail = EmailTemplates::campaignCompleted(['name' => 'Dyn', 'recipients' => 1, 'skipped' => 2, 'delivered' => 0, 'failed' => 0, 'cost' => 'BDT 0.40', 'campaignId' => 'c1']);

        $this->assertStringContainsString('Recipients', $mail['text']);
        $this->assertMatchesRegularExpression('/Recipients\D*1\b/', $mail['text']);
        $this->assertMatchesRegularExpression('/Skipped\D*2\b/', $mail['text']);
    }

    public function test_no_skipped_line_when_nothing_was_skipped(): void
    {
        $mail = EmailTemplates::campaignCompleted(['name' => 'Plain', 'recipients' => 5, 'skipped' => 0, 'delivered' => 5, 'failed' => 0, 'cost' => 'BDT 2.00', 'campaignId' => 'c2']);

        $this->assertStringNotContainsString('Skipped', $mail['text']);
        $this->assertStringNotContainsString('Skipped', $mail['html']);
    }
}
