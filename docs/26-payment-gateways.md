# 26. Online payment gateways as payment methods

Admin → Billing & finance → **Payment methods** manages two kinds of method:

| Kind | Types | Customer flow |
| --- | --- | --- |
| Manual receiving account (docs/22) | bKash, Nagad, Rocket numbers, bank account, other | "Pay manually": customer transfers, submits the transaction id, a SUPER_ADMIN approves |
| Online gateway | Stripe, SSLCommerz, EPS, bKash PGW (tokenized), Nagad PGW, aamarPay, ShurjoPay | Wallet → Top up → choose the gateway → hosted checkout → credited automatically |

Each type asks for exactly the fields its gateway needs (`backend/app/Services/Payment/Gateways/GatewayCatalog.php`,
served to the admin UI at `GET /api/v1/admin/payment-methods/catalog`).

| Gateway | Settings | Secrets (encrypted, write-only) | Sandbox |
| --- | --- | --- | --- |
| Stripe | Publishable key | Secret key, webhook signing secret (optional) | follows the key prefix (`pk_test_`/`sk_test_`) |
| SSLCommerz | Store ID | Store password | toggle |
| EPS | Merchant ID, Store ID, Username | Password, Hash key | toggle |
| bKash PGW | Username, App key | Password, App secret | toggle |
| Nagad PGW | Merchant ID, Merchant number, PG public key | Merchant private key | toggle |
| aamarPay | Store ID | Signature key | toggle |
| ShurjoPay | Username, Order prefix | Password | toggle |

## Storage and security

- `payment_methods.credentials`: JSON of the secret fields, encrypted with `Crypto::encryptSecret` (APP_KEY).
  Never returned by the API: the admin shape only says which secrets are set (`secretsSet`). Leaving a secret
  blank on edit keeps the stored value.
- `payment_methods.gatewayConfig`: the non-secret settings. `sandbox`: test mode.
- Every create/update needs the admin's current password and is audited with before/after values; for
  secrets only the *names* of changed secrets are logged (`secretsChanged`).
- A gateway cannot change type (its secrets belong to that gateway); add a new method instead.
- Gateways never appear in the manual "Pay manually" list, and manual accounts are never offered at checkout.

## Checkout and callbacks

- Checkout key is `gw:<payment_methods.id>`. The payment row stores `paymentMethodId`, `provider` = the gateway key
  (`stripe`, `eps`, `bkash`, ...) and `metadata.gatewayRef` = the gateway's own id for that checkout.
- All gateway URLs use `FRONTEND_URL` (the public site), carry `?payment=<id>`, and are proxied by Next.js to Laravel:
  - browser return: `/api/v1/payments/{gateway}/return`
  - server notification: `/api/v1/webhooks/payments/{gateway}`
- A success is only credited after a server-to-server check with the gateway **for our stored `gatewayRef`**
  (never the id in the browser URL), and only if the gateway reports the full amount (`PaymentService::complete`
  compares it with the payment total). Failure/cancel returns never change a payment. Duplicate callbacks are idempotent.

| Gateway | Verification |
| --- | --- |
| Stripe | GET Checkout Session: `payment_status=paid`, currency `bdt`, `client_reference_id` = payment. Webhook `checkout.session.completed` / `async_payment_succeeded` verified with `Stripe-Signature` (HMAC-SHA256, 5 min tolerance) |
| SSLCommerz | validationserverAPI (existing adapter) |
| EPS | `CheckMerchantTransactionStatus` → `Status=Success` |
| bKash | `execute`, falling back to `payment/status` → `transactionStatus=Completed` |
| Nagad | `verify/payment/{ref}` → `status=Success` |
| aamarPay | `trxcheck/request.php` → `pay_status=Successful` |
| ShurjoPay | `verification` → `sp_code=1000` |

## Going live: checklist per gateway

1. Add the method with **sandbox credentials and Test mode on**; customers see a "Test mode" badge.
2. Do one real sandbox top-up end to end and confirm the wallet is credited once. The adapters are written to each
   gateway's public API docs and covered by faked-HTTP tests (`tests/Feature/PaymentGatewayTest.php`), but none has
   been run against a real merchant account yet.
3. Gateway-side setup shown in the dialog: Stripe webhook endpoint and events; Nagad needs this server's IP
   (`SERVER_PUBLIC_IP`) and domain whitelisted; bKash/EPS/aamarPay/ShurjoPay need the domain registered.
4. Replace with live credentials, turn Test mode off, and keep the method inactive until a small live payment succeeds.

Amounts are charged in BDT. Stripe must have BDT enabled for the account.
