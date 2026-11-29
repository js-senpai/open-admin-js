# Payments SDK idempotency (RC2 candidate)

The optional idempotencyKey field on CheckoutInput and RefundInput accepts 16–128 ASCII letters, digits, underscores or hyphens. Generate a random UUID once per intended operation, persist it with the immutable request, owner, provider account/mode and creation time before submission. Do not use email addresses, personal identifiers or credentials as keys. The adapter prefixes keys with openadminjs-v1-checkout- or openadminjs-v1-refund- and passes the result as Stripe request options. It does not put keys in metadata or derive a replacement key when parameters change. The same raw key in separate operations intentionally has different provider keys. Keep the namespacing stable across upgrades.

```ts
import { randomUUID } from "node:crypto";
import type { CheckoutInput, PaymentProvider, RefundInput } from "@openadminjs/payments";

// Illustrative: store in a durable application transaction before submission.
const operationKey = randomUUID();
const checkout: CheckoutInput = {
  idempotencyKey: operationKey,
  orderId: "order-fixture",
  lineItems: [{ name: "Item", unitAmount: 500, quantity: 1 }],
  currency: "USD",
  successUrl: "https://example.test/success",
  cancelUrl: "https://example.test/cancel"
};
// Persist checkout and the provider/account/mode, then call
// provider.createCheckout(checkout). A retry must load the persisted input.

const refund: RefundInput = {
  providerTransactionId: "pi_fixture",
  amount: 200,
  idempotencyKey: randomUUID()
};
// Persist the distinct refund operation before provider.refund(refund).
```

Existing calls with no key remain supported, but the package does not promise deduplication across those calls. Do not use unkeyed mutations in new financial workflows. The Stripe adapter relies on the provider's idempotency semantics, including parameter conflict detection and result replay. It does not add application-level automatic retries; the Stripe SDK has its own transport behavior. A network error, timeout, cached provider error or unknown response is not proof that an operation failed. Never retry with a newly generated key as an error fallback. Reconcile with the provider when the outcome is ambiguous; if retry is appropriate, use exactly the original key, immutable request and same provider account/mode within the application's bounded retry window.

Stripe API v1 keys can be pruned after at least 24 hours, after which the same key may execute again. Persist first-attempt time and enforce a conservative window well below this minimum; the stateless SDK cannot enforce it for the caller. The package does not verify ownership, persist financial state, reconcile webhooks, guarantee provider response freshness, or protect against lost application records. A returned checkout result may be a cached response rather than proof that the session remains open. Do not enable new live payment flows merely because the SDK accepts a key. Existing test-only API payment service has its own order linkage, bounded retry window and keys; it is not migrated to this prefix because changing provider keys for in-flight operations can duplicate them.

The development mock keeps separate caches of up to 1000 checkout and refund keyed results per instance. Same key and same effective parameters replay a defensive flat copy; changed parameters fail; new keyed operations fail closed at capacity, never evict earlier entries. Mock fingerprints normalize object property ordering and preserve array ordering. Unkeyed calls remain independent and receive unique mock IDs. The mock does not persist across process or instance restarts, remains disabled in production, and does not simulate Stripe's financial state, retention or all validation semantics.

See [Stripe API v1 idempotency](https://docs.stripe.com/api/idempotent_requests) and [stripe-node request options](https://github.com/stripe/stripe-node/wiki/Passing-Options). No live Stripe request is necessary for this acceptance. Provider account binding, durable business outbox, reconciliation and retention are separate release gates.
