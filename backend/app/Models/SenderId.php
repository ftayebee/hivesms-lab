<?php

namespace App\Models;

use App\Enums\SenderIdStatus;
use App\Enums\SenderType;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Table `sender_ids`. */
class SenderId extends BaseModel
{
    use HasFactory;
    use HasUuids;

    protected $table = 'sender_ids';

    const CREATED_AT = 'createdAt';

    const UPDATED_AT = 'updatedAt';

    /** Privileged columns are deliberately absent: services set them with forceFill(). */
    protected $fillable = [
        'organizationId',
        'value',
        'type',
        'purpose',
        'sampleMessage',
        'documents',
        'isDefault',
        'submittedById',
    ];

    /** Application-side defaults (as the Prisma client applied them). */
    protected $attributes = [
        'status' => 'PENDING',
        'documents' => '[]',
        'isDefault' => false,
    ];

    protected function casts(): array
    {
        return [
            'type' => SenderType::class,
            'status' => SenderIdStatus::class,
            'documents' => 'array',
            'isDefault' => 'boolean',
            'reviewedAt' => 'datetime',
            'approvedAt' => 'datetime',
            'createdAt' => 'datetime',
            'updatedAt' => 'datetime',
        ];
    }

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class, 'organizationId');
    }

    /**
     * A reseller's sender ID that stops being approved (suspended, rejected, unassigned from the
     * catalog) is suspended for every customer it was shared with, whichever path changed it.
     */
    protected static function booted(): void
    {
        static::updated(function (SenderId $s) {
            if (! $s->wasChanged('status') || $s->status->value === 'APPROVED' || $s->getOriginal('status')?->value !== 'APPROVED') {
                return;
            }
            $shared = static::query()->where('sharedFromId', $s->id)->where('status', 'APPROVED')->get();
            foreach ($shared as $child) {
                $child->forceFill(['status' => 'SUSPENDED', 'isDefault' => false, 'rejectionReason' => 'No longer available from your provider', 'reviewedAt' => now()])->save();
            }
        });
    }

    public function sharedFrom(): BelongsTo
    {
        return $this->belongsTo(SenderId::class, 'sharedFromId');
    }

    public function campaigns(): HasMany
    {
        return $this->hasMany(Campaign::class, 'senderIdId');
    }
}
