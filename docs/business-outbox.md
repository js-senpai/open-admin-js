# Private business outbox (opt-in dispatcher preview)

This additive RC2 candidate adds a private OutboxEvent table to the jobs module. Existing JobLog remains diagnostic-only. No worker is registered by default and no admin or API resource is registered for it.

In trusted application server code, call the internal producer within the same interactive Prisma transaction as the business mutation:

```ts
import { appendBusinessIntent } from "./outbox/business-outbox";

await prisma.$transaction(async (tx) => {
  const record = await tx.post.update({ where: { id }, data: { title: "Updated" } });
  await appendBusinessIntent(tx, {
    topic: "example.post.sync.v1",
    key: operationId, // stable, 16–128 ASCII letters/digits/underscore/hyphen
    reference: record.id
  });
});
```

The example import is relative to an application source root; adjust it for your file location. A trusted resource lifecycle hook may pass its existing transaction client instead. Do not open a second transaction, pass the global Prisma service, invoke external I/O in the transaction or catch an intent failure and commit the business mutation anyway. This is internal application code, not a new public SDK contract.

The topic is a versioned lowercase dotted identifier (maximum 96 characters). Reference is a non-secret identifier (1–128 ASCII letters/digits/underscore/hyphen), not a payload. Do not store personal data or credentials in references, topics or keys. The producer hashes the topic and caller's stable key; repeating the same identity and reference returns the existing ID without resetting its status. Conflicting references fail. This does not deduplicate a repeated business mutation. Concurrent database errors must abort the outer transaction; only retry an entire operation if its business semantics are idempotent.

The schema migration is additive. For existing projects, back up and test on a disposable restored database, review the generated provider-specific migration and preserve custom schema and migration history. Do not drop the table as application rollback; retain pending evidence. PostgreSQL migration SQL is supplied; MySQL/SQLite require their own reviewed migration plan.

An internal opt-in dispatcher is available. No default activation, public SDK registration or exactly-once guarantee is provided. See [ADR 0003](../architecture/adr/0003-business-outbox.md).

## Dispatcher activation and outcomes

Instantiate BusinessOutboxDispatcher with the **root Prisma client**, never an interactive transaction, and a Map of explicitly reviewed versioned topics to handlers. Call runBatch() from a trusted scheduler or start() for a 15-second interval; await stop() before disconnecting Prisma. No built-in handler or AppModule activation is supplied. In application-owned startup code, construct the dispatcher with `new BusinessOutboxDispatcher(prisma, new Map([["example.post.sync.v1", reviewedHandler]]))`, then explicitly call `start()`. The reviewed handler is responsible for immutable business data lookup and provider-specific authorization and effect reconciliation. Use the same topic meaning and synchronized UTC clocks across replicas. Review handler-specific authorization, provider account identity and immutable request data before enabling each topic.

The dispatcher processes at most ten expired claims and ten due rows per batch, one handler per instance, up to 32 allowed topics. Claims use conditional updates, random lease tokens and a 60-second lease. Completion requires the matching token and an unexpired lease. This fences database state, not arbitrary remote effects. A 30-second handler wait limit signals cooperative cancellation. A timed-out handler that ignores cancellation blocks new handler execution in that instance until it settles; stop does not forcefully terminate it. Database operations and synchronous blocking code require independent deployment timeouts. Never treat an abort signal as proof that a provider did nothing.

- pending: due work for registered topics; unregistered topics remain pending.
- processing: durable claim before invoking a handler.
- completed: handler explicitly confirms its effect is complete.
- retry (handler result): use only with positive evidence that **no effect occurred**. Reschedules pending with 1, 2, 4, 8-second backoff; the fifth attempt becomes dead.
- uncertain: ambiguous claim/effect, expiry, exception, timeout or invalid result; no automatic replay. An expired claim is quarantined by a subsequent batch, including if its topic is no longer registered.
- dead: exhausted explicitly safe attempts; no automatic reset.

Handlers must use the stable event ID as an application-owned provider idempotency identity where supported and never derive a new identity from attempt. Do not return retry for network errors, lost acknowledgements or partial effects. Review uncertain/dead records using provider evidence and operator authorization, outside the dispatcher; do not blindly reset the status. Only a separately reviewed reconciliation procedure may create a compensating business action. The framework supplies no provider-specific reconciliation tool. A private terminal-only assertion helper is described below.

Keep all intent and terminal rows for the full business deduplication horizon; this preview does not delete any rows, and deleting completed rows reopens duplicate submission risk. Monitor row counts, oldest due/uncertain rows and database capacity with private operator tooling; do not log references or provider errors. Back up the outbox with business data, keep producers disabled when rolling back the application, and retain both additive migrations and outstanding evidence. In-place terminal compaction is explicitly opt-in; physical archive export and provider-specific live acceptance remain open.


## Trusted operator reconciliation and retention

The internal `resolveUncertain(rootPrisma, { id, decision, evidenceId, attempt })` helper accepts only completed (verified effect) or dead (abandoned; not proof of no effect). Before calling it, independently verify the provider account, stable event identity and outcome; quiesce and verify any in-flight handler or provider work. A cleared lease alone does not prove the remote effect has stopped. The caller must enforce operator authorization, maintain a separate protected case record with actor, evidence and approval, and supply only an opaque non-secret case ID. The helper stores its scoped digest and resolution time, not the evidence or operator credentials. It is not a provider verification API or a public endpoint. Identical resolution is idempotent; a conflicting attempt, state or evidence returns false. No operation is reset, requeued or sent externally.

The internal `compactTerminalBatch(rootPrisma, cutoff)` helper processes at most 100 completed/dead records per explicit call, only after at least 90 days since last update and with no active lease. It replaces the reference with a scoped digest and sets archivedAt without changing identity, topic, status, attempts or resolution evidence. Repeated matching producer input still resolves to the same event; conflicting references fail. There is no delete, cron, physical archive export, or automatic purge. Digests are not encryption or anonymization; never store sensitive references. Keep event IDs indefinitely (or design a separately approved key-expiry protocol); this does not bound row count or total DB storage.

Stop producers and dispatchers, verify backups and deploy the matching schema/client and all new producers before enabling compaction. An older producer will reject an archived replay rather than create a second event; rollback must retain all three migrations and compacted records. Set a business-specific retention policy no shorter than the code minimum; the cutoff must use synchronized clocks and a verified recovery horizon. Monitor malformed and unresolved rows separately. No live provider reconciliation or cross-provider concurrent acceptance is implied.
