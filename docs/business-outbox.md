# Private business outbox (producer preview)

This additive RC2 candidate adds a private OutboxEvent table to the jobs module. Existing JobLog remains diagnostic-only. No built-in worker consumes this table and no admin or API resource is registered for it.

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

No automatic relay, provider reconciliation, retention enforcement, handler fencing, SDK registration or exactly-once guarantee is provided. Do not enable external effects by polling pending rows manually without a separately reviewed handler and dispatch protocol. See [ADR 0003](../architecture/adr/0003-business-outbox.md).
