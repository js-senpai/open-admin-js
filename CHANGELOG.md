# Changelog

## Unreleased (RC2 candidate)

- Admin shell: retryable navigation loading, native accessible mobile navigation and command search, cancellable bounded search and safe result routing.

- Admin resource UI: project effective session grants, guard direct create/edit routes, make record details keyboard/touch accessible, and add labelled scroll region and native sort buttons.

- Admin tables: page-scoped bulk selection, destructive confirmation, per-record result reporting, refresh after ambiguous mutations, and native up/down or drag reorder on verified contiguous pages.

- Admin tables: typed server-side filters, explicit apply/remove/reset, page sizes, bounded page navigation and recovery after record removal. Row reorder is unavailable on filtered/search/non-order views.

- Admin resource tables: explicit keyboard/button inline saves with validation and single-flight protection, sensitive column filtering, bounded debounced list search, stale response cancellation and explicit read retry.

- Admin relation pickers: bounded debounced reads, stale-response fencing, explicit retry/empty states, native clear and keyboard focus.

- CI: defer expensive matrices and duplicate diagnostics on draft PR updates, preserve full review/main/release checks and cancel superseded PR runs.

- Admin resource forms: validate payloads before submission, preserve omitted/unchanged fields, expose bounded server validation errors, prevent concurrent submits and fence create/edit loading by route identity.

- Payments SDK: optional stable operation idempotency keys for checkout/refund, independent Stripe request namespaces, bounded development mock replay and conflict detection. Existing unkeyed API remains compatible; no live acceptance or publication.

- Mail: durable one-shot claims for built-in logical messages, generic uncertain-delivery handling, atomic password-reset token/audit and a 60-second issuance cooldown. No automatic SMTP replay.

- Storage: transactionally record opaque file deletion intents, preserve referenced keys, opt in to volume-scoped recovery, and retain bytes on ambiguous upload commits.

- Test-mode commerce: confirm provider checkout identity and durable linkage before returning URLs; retain early known-order full refunds for signed redelivery and reject incompatible payment transitions. No live payments enabled.

- Queue: persist maintenance dispatch intent before Redis, reconcile pending work after Redis loss and stop at durable terminal evidence. Demo only; not exactly-once business delivery.

- Authentication: serialize credential-bound session issuance and password resets, roll back failed refresh signing, support refresh-credential revocation without rotation, and share secure admin cookie options.

- Security: enforce exact HTTP permission slugs and explicit handler opt-in for personal read-only API tokens; share issuance and live scope filtering. No schema or seed changes.

- Operations: add strict PostgreSQL/local-storage backup bundle integrity checks and a disposable restore rehearsal; correct the quiesced capture procedure. No production restore automation.

- Assistant: enforce a single DNS/HTTPS deadline, fixed TLS identity, bounded text-only replies and a BFF fence around read-only assistant routes. Opt-in only; no legacy actions restored. See `docs/assistant-security.md`.

- Queue: user-scoped idempotency keys, bounded Redis producer operations, explicit availability, retry-aware idempotent event logs and safe demo worker payloads. See `docs/queue-reliability.md`.

- Storage: bounded reads, canonical upload validation, matching file extensions/MIME, validated media transforms and explicit post-commit hook failure semantics. Storage runtime RC2 is unpublished.

- API: require independent plugin API route/hook capabilities, reject duplicate registration, stage plugin startup, and restore displaced resource hooks on plugin removal. Trusted plugins are not sandboxed. See `docs/plugin-registration.md`.

## 0.2.0

- CLI: hardened scaffold (git-safe `.gitignore`/`.env.example`, crypto JWT secrets, atomic generation).
- CLI: `doctor` and `security check` with structured pass/warn/fail output and `--json`.
- CLI: real `db migrate|seed|studio|reset` execution, fixed `--version`/unknown-command routing.
- CLI: PostgreSQL, MySQL, and SQLite support in `openadminjs create` (pnpm-only).
- API: SQLite runtime JSON codec (`json-field-codec.ts`) for transparent Json field support.
- API: Apollo Server 5 landing page (fixes peer dependency conflict with `@nestjs/apollo`).
- CI: database matrix (PostgreSQL, MySQL, SQLite), expanded CLI tests, npm pack inspection.

## 0.1.0

- Initial MVP scaffold: CLI, resource system, API/admin/web apps and brand system.
