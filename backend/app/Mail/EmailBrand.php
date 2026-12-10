<?php

namespace App\Mail;

use App\Models\Organization;
use App\Models\OrganizationMember;
use App\Models\User;
use App\Models\WhiteLabel;

/**
 * The brand an email is written in. A reseller's customers must never see our name, address or
 * domain, so their emails carry the reseller's brand name, links to the reseller's domain and the
 * reseller's support address. Everyone else gets the platform brand (null).
 *
 * @phpstan-type Brand array{name: string, baseUrl: string, supportEmail: ?string}
 */
final class EmailBrand
{
    /** @return Brand|null */
    public static function forOrganization(?string $organizationId): ?array
    {
        if (! $organizationId) {
            return null;
        }
        $resellerId = Organization::query()->whereKey($organizationId)->value('resellerId');
        if (! $resellerId) {
            return null;
        }
        // Suspended brands keep their name too: their customers must still not see ours.
        $wl = WhiteLabel::query()->where('organizationId', $resellerId)->whereIn('status', ['APPROVED', 'SUSPENDED'])->first(['brandName', 'domain', 'supportEmail']);
        if (! $wl || ! $wl->domain || ! $wl->brandName) {
            return null;
        }

        return ['name' => (string) $wl->brandName, 'baseUrl' => self::origin((string) $wl->domain), 'supportEmail' => $wl->supportEmail ?: null];
    }

    /** The brand of the organization the user belongs to (their first active membership). @return Brand|null */
    public static function forUser(User $user): ?array
    {
        $orgId = OrganizationMember::query()->where('userId', $user->id)->where('status', 'ACTIVE')->orderBy('createdAt')->value('organizationId');

        return self::forOrganization($orgId);
    }

    /** https://reseller-domain, keeping the scheme and port of our own site (http://x.localhost:3000 in development). */
    private static function origin(string $domain): string
    {
        $own = parse_url((string) config('smsflow.frontend_url')) ?: [];
        $scheme = $own['scheme'] ?? 'https';
        $port = isset($own['port']) ? ':'.$own['port'] : '';

        return "{$scheme}://{$domain}{$port}";
    }
}
