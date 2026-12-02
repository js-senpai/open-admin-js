# Runtime security follow-ups (M2)

Source review at 3c40798. Characterization tests are not proof that the following defects are fixed. Runtime behavior changes require new package versions and compatible dependent versions; do not publish changed historical RC bytes.

| ID | Priority | Source observation | Acceptance for remediation |
| --- | --- | --- | --- |
| M2-NEST-01 | High | sanitizeRecord only filters top-level fields; relation/JSON objects may retain nested sensitive names or fields governed by another resource. | Define explicit nested authorization/redaction contract; preserve Date/Decimal and approved JSON semantics; test REST/GraphQL, lists and details with denied relation fields. |
| M2-NEST-02 | High | systemScope settings prefix query uses startsWith ai. while record/write checks lower-case; PostgreSQL and other providers may differ. | Test case variants on three DBs and exclude reserved records before counts/pagination; preserve ordinary settings. |
| M2-NEST-03 | Medium | search applies contains to any searchable field, coercion accepts arbitrary strings/numeric syntax, lists are unbounded. | Validate field/operator compatibility and input bounds; negative tests by provider; no silent permission bypass. |
| M2-MAIL-01 | High | built-in templates interpolate raw values and URL attributes; inherited properties can resolve via dotted lookup. | Preserve documented plain-text renderTemplate compatibility; define escaped HTML and validated URL rendering for built-ins, own-property traversal; negative tests for HTML injection and unsafe URLs. |
| M2-MAIL-02 | Medium | SMTP joins address arrays into strings, which loses structured address objects; lazy transport initialization may race. | Preserve typed recipient arrays, test mixed addresses/attachments, errors and concurrent initialization with mocked transport. |
| M2-PAY-01 | High | metadata spread can override orderId; mock webhook defaults missing type to success and accepts unsigned JSON. | Reserve authoritative order ID, restrict mock to approved dev/test paths, reject invalid events and verify signatures/idempotency in app service. |
| M2-PAY-02 | Medium | mock checkout appends ? even when URL contains a query; refund amount truthiness can omit zero. | Validate checkout URL and refund amounts, test malformed inputs and explicit zero policy without real payments. |
| M2-ADMIN-01 | Medium | preferences are per-resource localStorage keys, not per-user/realm. | Decide whether user scoping/reset is needed, preserve allowed-field filtering and SSR; never store auth tokens or private records. |

Proposed order: Nest ownership/redaction and query contract; payment identity/webhook boundaries; mail escaping and structured addresses; preferences UX. Confirm affected call sites and threat models before changing public semantics. Track separate acceptance specs and version decisions. No live SMTP/Stripe calls, production migration or publication.

M2-02 implementation: generic Nest responses project JSON with bounded sensitive-name redaction and omit unapproved nested relation/structured objects; reserved setting prefix query covers all ASCII case variants. Regression and installed REST/GraphQL smoke pending. JSON redaction is conservative and not arbitrary nested RBAC; custom editors must not reconstruct hidden JSON from a generic read. Separate target-resource authorization, write semantics and other M2 items remain open. Versions nest 0.2.0-rc.2 / CLI 0.3.0-rc.2, unpublished.

Fresh review M2-02: guarded generic JSON replacement when projection differs, using a scoped re-read inside a serializable transaction; admin edit omits unchanged JSON. Prevents ordinary read/edit round-trip from silently deleting hidden keys. Dedicated authorized editors, before-hook side effects, concurrency retry UX and complete provider smoke remain follow-up/verification items.

GraphQL integration run 46231567652 reached the settings assertion after REST passed on all providers. The global validation whitelist rejected unannotated argument DTOs in direct regression testing design; add class-validator decorators and explicit resolver DI, preserve production introspection off. Root cause of installed failure remains to be confirmed in rerun.

M2-03: generic payments adapter now owns orderId in Checkout Session and PaymentIntent metadata, refuses missing checkout URLs and invalid checkout/refund inputs, preserves mock redirect query/fragment, blocks mock in production, and does not map malformed mock or unpaid signed checkout events to success. Refund mapping uses amount_refunded. Signed event mapping is not authorization to change an order: consumers must verify provider session/intent, order, amount, currency, idempotency and state transactionally. Generic adapter permits HTTPS/loopback redirects; caller still owns redirect-host allowlisting and provider request idempotency. Application Store service uses separate test-mode Stripe/reconciliation code; no live calls or release executed. Regression CI pending.

M2-04: shipped mail templates now use escaped placeholders, own-property traversal and validated links, with message subject authoritative; custom raw HTML remains trusted caller input. SMTP preserves structured addresses, denies filesystem/URL attachment access, validates header controls and uses single-flight transport creation with retry on initialization failure. Existing default mock behavior retained. Live delivery, SMTP TLS policy, URL-host allowlisting and mock retention remain separate. CI pending.

M2-05 bounds search (256), filter count (32), scalar size (1024), in list (100 items/8192 chars), sort syntax, page limit (100) and offset (1,000,000). REST/GraphQL share field/operator validation; global search uses the same searchable-field predicate. Dates must be ISO calendar dates or zoned timestamps; numeric syntax excludes radix notation, decimal uses string precision. Invalid query fails before Prisma. Scalar relation ID equality/in preserved; structured/JSON filters and sort rejected. SQL wildcard semantics, actual schema-field mapping, DB query timeouts and cursor pagination remain separate. RC2 unpublished, CI pending.

M2-06: generic CRUD before/after hooks and audit run in one interactive DB transaction; update/delete use Serializable and in-transaction scope checks. Failed hooks roll back DB changes; no automatic hook retry. External I/O and detached effects are not transactional and are prohibited by the hook contract, not mechanically sandboxed. File deletion happens only after commit. Custom actions, reorder, API/media hooks and durable outbox remain separate. Real PostgreSQL rollback suite added; CI pending.

M2-07: bounded BFF body size/time, strict content length, path/query limits, client cancellation and upstream deadline; response allowlist JSON and authenticated file attachment, sandbox CSP, no-store and nosniff. Reject unexpected upstream media and redirects without forwarding credentials or cookies. No retry of mutations; timeout after response headers is stream failure, not a replacement status. Auth-specific proxies and quotas remain separate. CI pending.

M2-08 adds bounded authentication proxy requests/responses (login 16 KiB/15s; upstream JSON 64 KiB/30s), safe token checks, generic error responses, no-store/no-referrer and defensive OIDC callback validation. Prior BFF test constructor type fixed. Combined CI pending; no production IdP/SMTP/payment acceptance or publication. See docs/m2-security-review.md.

M2-09: trusted plugin registration now checks mixed API surfaces independently, stages registration until startup succeeds, rejects duplicate IDs and reserves the core source; replacement chains are restored on removal. Shutdown, external side effects, dispatch authorization, package format and full capability conformance remain open. CI evidence pending. See docs/plugin-registration.md.

M2-10: API upload validation before and after media transforms, exact size and metadata, nonfatal post-commit hooks, bounded local reads and hard-link rejection; storage RC2 unpublished. See docs/storage-security.md. CI pending; backup/restore, durable cleanup, quota and malware scanning remain separate.

M2-11: maintenance queue producer/worker hardening with bounded waits, scoped request IDs, explicit availability, deterministic event logs, bounded retention and generic errors. Real Redis/PostgreSQL opt-in CI test added; no exactly-once external effects or durable enqueue/outbox guarantee. See docs/queue-reliability.md. CI pending.

## Current reconciliation

See [M2 acceptance checkpoint](m2-acceptance-checkpoint.md) for updated CI evidence and residual risk mapping through M2-17. Earlier pending statements above are historical, not current workflow statuses.
