<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Table `white_labels`: a reseller's white-label request and, once approved, their brand
 * (docs/26-white-label.md). One per reseller organization; a rejected or cancelled request is
 * reused when they apply again.
 */
class WhiteLabel extends BaseModel
{
    use HasUuids;

    protected $table = 'white_labels';

    const CREATED_AT = 'createdAt';

    const UPDATED_AT = 'updatedAt';

    protected $fillable = [];

    protected function casts(): array
    {
        return [
            'customerMaskingRate' => 'decimal:4',
            'customerNonMaskingRate' => 'decimal:4',
            'setupFee' => 'decimal:2',
            'domainFee' => 'decimal:2',
            'monthlyFee' => 'decimal:2',
            'paidUntil' => 'datetime',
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

    public function reviewedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reviewedById');
    }

    /** Live on its domain: approved, or suspended only for its brand (customers can still send). */
    public function isLive(): bool
    {
        return $this->status === 'APPROVED';
    }
}
