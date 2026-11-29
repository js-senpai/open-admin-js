# Acceptance

Previous exact head 613c6ba: CI 46271766820, agent 46271766733 and diagnostics 46271766740 succeeded; baseline 46271766787 failed. AC-01/02: authored nine QueueService regression cases. AC-03: two disposable Redis/PostgreSQL integration scenarios, including lost acknowledged waiting job and new producer recovery. Existing CI integration step covers both. Full test execution NOT RUN locally: checkout DNS unavailable, pnpm absent. New exact-head CI required; no manual rerun. AC-04: proposed ADR and external-effect boundary notes; general business outbox and live provider reconciliation remain open. No release approval.

AC-05: seven authored mocked provider/database regressions for checkout mismatch, competing durable link, same-key retry after DB failure, retrieved identity, out-of-order full refund, incompatible paid event and ambiguous refund. No live provider calls or full test execution locally. The reusable SDK and unmatched/partial refunds are not covered by this slice.

AC-06/07: eight storage-helper regressions, updated upload rollback/uncertainty expectations, and one disposable PostgreSQL + temporary-filesystem transaction/relay scenario. Existing integration job exercises the new scenario; full execution NOT RUN locally (DNS/pnpm unavailable). Automatic relay requires explicit operator volume identity; upload reservations and general outbox remain open.
