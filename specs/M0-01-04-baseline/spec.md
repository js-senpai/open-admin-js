# M0-01 — Release, coverage and compatibility baseline

Scope: M0-01, M0-02 and M0-04. Read-only evidence; no release, dependency upgrade, deployment, migration to production or branch-protection mutation.

## Acceptance
- AC-01: Record public npm dist-tags, exact candidate availability and integrity for CLI and every runtime package; compare against original tested release archives. Distinguish missing, mismatch, unavailable and match.
- AC-02: Collect per-project Vitest V8 line/branch/function/statement coverage and durations on an isolated frozen checkout with a temporary matching coverage provider. Explicitly mark missing tests and non-Vitest coverage as not measured; retain results on failure.
- AC-03: Generate deterministic package graph and compatibility inventory from manifests; reject unknown internal dependencies and cycles. Document published entrypoint policy, support boundaries and deprecation.
- AC-04: Read-only Linux CI produces downloadable evidence without publishing; distinguish historical CI and fresh results.
- AC-05: Record actual run links, results and unresolved operator-only gates before closing M0.

## Non-goals
No percentage thresholds yet, no claim that workspace coverage includes external integration paths, no public publication or release promotion. The historical archive is the comparison target, not a rebuilt tarball.

Coverage refinement: keep the frozen workspace dependency graph unchanged by installing the matching provider in a temporary external directory. Check the API's actual generated client import. A zero-denominator report is not a coverage percentage: only the three inspected type-only contract packages may be marked not applicable, and only after passing their tests and producing a complete empty report.

Observed V8 edge case: type-only reports have zero lines/statements but may contain synthetic fully covered branch/function counters. Require both executable denominators to be zero and branch/function counters to be present, nonnegative and fully covered. Missing/incomplete reports still fail; real executable coverage takes precedence.
