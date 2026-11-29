# Evidence

Original PR #49 head d7b73cc: Agent policy Linux/Windows passed (46215389792), runtime diagnostics passed (46215389746); core lint/typecheck/test/build passed in CI 46215389745; remaining integration jobs were running at observation. This is evidence for that head only.

Tests written before implementation; local RED and GREEN NOT RUN (network and pnpm unavailable). New baseline workflow pending. No release, deployment or production mutation. Registry unverified until registry.json is read. Coverage unmeasured until coverage-index.json is inspected. The temporary provider overlay is not part of the committed dependency graph. No percentage gate yet. Owner-only branch protection/release confirmation remains open.

First baseline run 46215908282, registry/graph job 141199867902: four unit tests passed; graph failed with ENOENT for a directory without a manifest, so registry steps were skipped. Added regression fixture and corrected discovery; registry now runs before graph, and graph runs even when registry fails. Re-run evidence pending.
