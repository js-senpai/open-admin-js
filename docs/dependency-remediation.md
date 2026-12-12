# Dependency remediation — batch 1 (2026-12-12)

Status: candidate; release blocked until full validation. Parent: 14af151fefd043fcb2f6433402e4c50247240bd2.

## Scope and acceptance

- Reuse the security-relevant lockfile hunks from Dependabot PR #41 (Next.js 15.5.18 to 15.5.21) and #44 (PostCSS 8.5.12 to 8.5.23; Nano ID 3.3.11 to 3.3.18). Preserve candidate-only workspace changes and omit unrelated Babel, Vitest and native optional dependency churn.
- No change to package manifests, API contracts, release version or advisory thresholds. Existing manifest ranges are retained. This batch changes the resolved workspace graph, not every future generated project resolution.
- Static acceptance: no old resolved versions of these three packages, no duplicate top-level package/snapshot keys, exact matching upstream diff contexts except shared Next/PostCSS context and three identical Vite dependency lines.
- Runtime acceptance: pinned pnpm frozen install, workspace CI, both production and development audits, installed candidate matrix and clean registry consumer/scaffold acceptance before publication. None of those gates may be waived.

## Evidence and limitations

Direct local GitHub and npm DNS resolution failed; pnpm unavailable. The lockfile candidate was assembled from actual Dependabot lockfile hunks, not regenerated locally. The selected hunks use upstream integrity values. Static context and duplicate-key checks passed; actual pnpm parse/resolution, install and runtime tests are pending CI.

The engineering baseline workflow adds one read-only advisory triage job on dependency-related pushes to the stabilization branch. It skips the expensive coverage/registry jobs for these push events. It attempts both audit scopes, preserves exit codes and records advisory IDs, patched/vulnerable ranges and affected paths. No advisory suppression, automatic dependency fixes, publish, secrets or write permissions. Shell syntax and sample jq projection checked locally; live execution pending. Full release gates remain unchanged.

Next: review the fresh triage records, update the remaining vulnerable dependency paths with compatible versions and verified resolver output, then re-audit. Do not equate historical advisory counts or a green draft CI with stable acceptance.
