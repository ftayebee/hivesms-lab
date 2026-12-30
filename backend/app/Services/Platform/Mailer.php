<?php

namespace App\Services\Platform;

use App\Mail\EmailBrand;
use App\Mail\EmailTemplates;
use App\Mail\TransactionalMail;
use App\Models\User;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Throwable;

/**
 * Sends (queues) a transactional email without ever throwing: email problems are logged and must
 * not break the user flow that triggered them (same contract as sendEmail in services/email).
 */
class Mailer
{
    /**
     * Renders an email for a user in the brand they signed up under (a reseller's customers never
     * see ours) and sends it.
     *
     * @param  callable(): array{subject: string, html: string, text: string, tag: string}  $render
     */
    public function sendToUser(User $user, callable $render): void
    {
        $this->send($user->email, EmailTemplates::withBrand(EmailBrand::forUser($user), $render));
    }

    /**
     * Same for an email about an organization (team invitations, notifications).
     *
     * @param  callable(): array{subject: string, html: string, text: string, tag: string}  $render
     */
    public function sendForOrganization(string $to, ?string $organizationId, callable $render): void
    {
        $this->send($to, EmailTemplates::withBrand(EmailBrand::forOrganization($organizationId), $render));
    }

    /** @param array{subject: string, html: string, text: string, tag: string, fromName?: string, replyTo?: ?string} $email */
    public function send(string $to, array $email): void
    {
        try {
            Mail::to($to)->queue(TransactionalMail::fromTemplate($email));
        } catch (Throwable $e) {
            Log::error('email send failed', ['to' => self::maskEmail($to), 'tag' => $email['tag'], 'error' => $e->getMessage()]);
        }
    }

    public static function maskEmail(string $email): string
    {
        $parts = explode('@', $email, 2);

        return count($parts) === 2 ? mb_substr($parts[0], 0, 2).'***@'.$parts[1] : '***';
    }
}
