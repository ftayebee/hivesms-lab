<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Api\V1\ApiController;
use App\Models\WhiteLabel;
use App\Services\WhiteLabel\WhiteLabelService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Staff side of white labels (docs/26): review, approve (charges the reseller), reject, suspend, fees. */
class AdminWhiteLabelController extends ApiController
{
    public function __construct(private readonly WhiteLabelService $wl) {}

    public function index(Request $request): JsonResponse
    {
        $q = $request->validate(['status' => ['nullable', 'in:PENDING,APPROVED,REJECTED,SUSPENDED,CANCELLED'], 'q' => ['nullable', 'string', 'max:100']]);
        $page = $this->wl->list($q['status'] ?? null, $this->page($request), $q['q'] ?? null);

        return $this->ok($page->getCollection()->map(fn (WhiteLabel $w) => WhiteLabelService::adminShape($w))->values(), 200, [
            'page' => $page->currentPage(), 'pageSize' => $page->perPage(), 'total' => $page->total(), 'totalPages' => $page->lastPage(),
        ]);
    }

    public function show(string $id): JsonResponse
    {
        return $this->ok(WhiteLabelService::adminShape($this->wl->find($id)) + ['dns' => $this->wl->dnsTargets()]);
    }

    public function approve(Request $request, string $id): JsonResponse
    {
        $data = $request->validate(['note' => ['nullable', 'string', 'max:1000']]);

        return $this->ok(WhiteLabelService::adminShape($this->wl->approve($this->admin($request), $id, $data['note'] ?? null)), 200, ['message' => 'Approved. The brand is live and the fees were charged.']);
    }

    public function reject(Request $request, string $id): JsonResponse
    {
        $data = $request->validate(['note' => ['required', 'string', 'min:3', 'max:1000']], ['note.*' => 'Tell the customer why (at least 3 characters).']);

        return $this->ok(WhiteLabelService::adminShape($this->wl->reject($this->admin($request), $id, trim($data['note']))), 200, ['message' => 'Request rejected.']);
    }

    public function suspend(Request $request, string $id): JsonResponse
    {
        $data = $request->validate(['note' => ['required', 'string', 'min:3', 'max:1000']], ['note.*' => 'Give a reason (at least 3 characters).']);

        return $this->ok(WhiteLabelService::adminShape($this->wl->suspend($this->admin($request), $id, trim($data['note']))), 200, ['message' => 'White label suspended.']);
    }

    public function restore(Request $request, string $id): JsonResponse
    {
        return $this->ok(WhiteLabelService::adminShape($this->wl->restore($this->admin($request), $id)), 200, ['message' => 'White label restored.']);
    }

    public function fees(): JsonResponse
    {
        return $this->ok($this->wl->fees() + ['dns' => $this->wl->dnsTargets()]);
    }

    public function saveFees(Request $request): JsonResponse
    {
        $data = $request->validate([
            'setupFee' => ['required', 'numeric', 'min:0', 'max:10000000'],
            'monthlyFee' => ['required', 'numeric', 'min:0', 'max:10000000'],
            'domainFee' => ['required', 'numeric', 'min:0', 'max:10000000'],
        ]);

        return $this->ok($this->wl->saveFees($this->admin($request), array_map('strval', $data)), 200, ['message' => 'Fees saved. They apply to new requests.']);
    }
}
