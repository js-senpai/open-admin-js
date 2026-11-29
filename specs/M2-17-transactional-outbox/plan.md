# Plan

1. Preserve the existing read-only JobLog model and use a distinct internal intent name and deterministic ID. See proposed ADR 0002.
2. Persist before Redis, reconcile from durable terminal evidence, rotate pending batches by updatedAt and stop the relay during shutdown.
3. Characterize failures with service tests and an isolated Redis/PostgreSQL recovery fixture.
4. Review financial, mail, storage and hook boundaries separately; document unverified behavior and do not claim general exactly-once delivery.
