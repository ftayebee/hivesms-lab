<?php

namespace App\Models;

use App\Enums\PaymentMethodType;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\SoftDeletes;

/** Table `payment_methods`: manual receiving accounts configured by the Super Admin (docs/22). */
class PaymentMethod extends BaseModel
{
    use HasUuids;
    use SoftDeletes;

    protected $table = 'payment_methods';

    const CREATED_AT = 'createdAt';

    const UPDATED_AT = 'updatedAt';

    const DELETED_AT = 'deletedAt';

    protected $fillable = [];

    protected $attributes = [
        'requireProof' => false,
        'requireSenderNumber' => true,
        'active' => true,
        'sortOrder' => 0,
        'sandbox' => true,
    ];

    /** Encrypted gateway secrets: never serialized. */
    protected $hidden = ['credentials'];

    protected function casts(): array
    {
        return [
            'type' => PaymentMethodType::class,
            'qrImage' => 'array',
            'gatewayConfig' => 'array',
            'sandbox' => 'boolean',
            'minAmount' => 'decimal:4',
            'maxAmount' => 'decimal:4',
            'requireProof' => 'boolean',
            'requireSenderNumber' => 'boolean',
            'active' => 'boolean',
            'sortOrder' => 'integer',
            'createdAt' => 'datetime',
            'updatedAt' => 'datetime',
            'deletedAt' => 'datetime',
        ];
    }

    public function isGateway(): bool
    {
        return $this->type->isGateway();
    }

    /** @return array<string, string> decrypted gateway secrets (empty for manual methods) */
    public function secrets(): array
    {
        $raw = $this->getAttribute('credentials');
        if (! $raw) {
            return [];
        }
        $data = json_decode(\App\Support\Crypto::decryptSecret((string) $raw), true);

        return is_array($data) ? array_map('strval', $data) : [];
    }

    /** @param array<string, string> $secrets */
    public function setSecrets(array $secrets): void
    {
        $secrets = array_filter($secrets, fn ($v) => $v !== '');
        $this->setAttribute('credentials', $secrets ? \App\Support\Crypto::encryptSecret((string) json_encode($secrets)) : null);
    }
}
