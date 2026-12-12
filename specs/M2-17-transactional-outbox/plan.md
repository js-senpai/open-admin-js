# Plan

1. Preserve the existing read-only JobLog model and use a distinct internal intent name and deterministic ID. See proposed ADR 0002.
2. Persist before Redis, reconcile from durable terminal evidence, rotate pending batches by updatedAt and stop the relay during shutdown.
3. Characterize failures with service tests and an isolated Redis/PostgreSQL recovery fixture.
4. Review financial, mail, storage and hook boundaries separately; document unverified behavior and do not claim general exactly-once delivery.

5. Private business table, caller transaction, exact-topic opt-in dispatcher, conditional lease and bounded explicit safe retry; quarantine ambiguous effects.
6. Trusted terminal-only resolution and in-place reference compaction preserving identity and evidence; no purge or automatic activation.
7. Verify exact-head CI, then keep provider-specific and owner migration/activation gates separate from non-release development.
