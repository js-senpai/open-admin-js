# M2 acceptance checkpoint — 2026-11-30

**Implementation candidate verified; release gate BLOCKED.** Tested commit `635180243738f2c2a4d5d340e0085ef9d935d704` in draft PR #49. This documentation checkpoint records existing evidence, not a new runtime build, full security certification or owner approval. Original roadmap OpenAdminJS-Audit-Roadmap-v1.0 (2026-11-29) uses seven broader M2 groups; implementation spec numbers differ. The mapping below is a reconciliation against the recovered roadmap group descriptions, not a line-by-line independent audit of every original requirement.

## Exact-head evidence

- [CI 46400004278](https://github.com/js-senpai/open-admin-js/actions/runs/46400004278): all 13 jobs successful, including Node 20/22/24 CLI, legacy schema migration on PostgreSQL/MySQL/SQLite, installed scaffold on all three DBs and external runtime archives, independent runtime packages and release candidate inspection.
- [Workspace job 141783692347](https://github.com/js-senpai/open-admin-js/actions/runs/46400004278/job/141783692347): frozen install, lint, typecheck, tests, additional runtime contracts, Prisma validate/migrate deploy, backup bundle and disposable PostgreSQL recovery, resource lifecycle integration 9/9, session integration 6/6, Redis/PostgreSQL queue integration 2/2, build, security check and E2E succeeded. Release-only advisory execution was skipped by design on this PR; its regression step passed. Generic security:check success is not evidence of a clean dependency graph.
- Outbox producer 6/6, dispatcher 10/10, retention 7/7; nine lifecycle cases include transactional producer, concurrent dispatcher, retention/replay and storage cleanup. Payment reconciliation 7/7, mail claim 9/9, storage cleanup 8/8, plugin registration 14/14 and auth-proxy 12/12 passed.
- [Agent engineering 46400004303](https://github.com/js-senpai/open-admin-js/actions/runs/46400004303) and [runtime diagnostics 46400004241](https://github.com/js-senpai/open-admin-js/actions/runs/46400004241) successful. Not independent review or proof of absent vulnerabilities.
- [Engineering baseline 46400004210](https://github.com/js-senpai/open-admin-js/actions/runs/46400004210) failed on both production and development audits; registry job succeeded diagnostically. See below.

## Original roadmap reconciliation

| Original group | Implementation specs | Verified slice / remaining gate |
| --- | --- | --- |
| M2-01 lifecycle, transactions, idempotency | M2-06, M2-17 | Transactional CRUD/audit and opt-in outbox producer, dispatcher, terminal reconciliation and compaction; PostgreSQL integration verified. Custom actions, reorder, API/media hooks, trusted external effects and provider-specific reconciliation not fully covered. |
| M2-02 authorization, ownership, bounded queries | M2-01, M2-02, M2-05, M2-15 | Characterization, projection, reserved settings, query bounds and exact permission guards; workspace and installed matrix passed. Exhaustive negative REST/GraphQL/BFF ownership/field matrix, dedicated authorized editors, arbitrary nested RBAC, query timeouts and synthetic 10k/100k benchmarks remain open. |
| M2-03 BFF/auth/session/CSRF | M2-07, M2-08, M2-16 | Bounded proxies, cookie/session hardening and 6 PostgreSQL session cases; installed matrix passed. Real HTTPS/reverse proxy and IdP acceptance, comprehensive CSRF/header matrix and operational quotas remain open. |
| M2-04 plugin SDK conformance | M2-09 | Staged trusted registration, capabilities, duplicate/removal and rollback behavior; 14 registration tests passed. Complete lifecycle/shutdown, dispatch authorization, format/conformance and third-party review remain open. In-process plugins are not sandboxed. |
| M2-05 external effects and recovery | M2-03, M2-04, M2-10, M2-11, M2-14, M2-17 | Payment/mail/storage/queue guards, durable claims, bounded retry, backup verification and disposable PostgreSQL recovery passed their CI slices. Live provider reconciliation, upload reservation/orphan policy, quota/malware controls, full application restore, MySQL/SQLite/Redis/external-storage recovery and cross-provider outbox concurrency remain open. |
| M2-06 legacy AI isolation/read-only assistant | M2-12 | Opt-in bounded transport and read-only route/response controls included in green workspace. Full legacy/package reachability, real TLS/provider, auth/realm integration and retention/quotas still require acceptance. |
| M2-07 supply chain | M2-13 | Action and container pins, archive/history checks, SBOM and release audit gates implemented; policy and artifact jobs passed. Actual advisory remediation is BLOCKING; independent schema validation, provenance/attestation and comprehensive scanning remain separate. |

All seventeen implementation spec groups are represented in the candidate. Do not equate the number of groups with all original acceptance criteria met. Earlier historical acceptance files remain historical; this document supplements, not rewrites, their NOT RUN local evidence.

## Blocking release evidence

[Audit job 141783691862](https://github.com/js-senpai/open-admin-js/actions/runs/46400004210/job/141783691862):

| Scope | Critical | High | Moderate | Low | Total findings | Unique advisories within scope |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Production | 4 | 37 | 38 | 3 | 82 | 75 |
| Development | 9 | 55 | 81 | 15 | 160 | 136 |

Both reports are not-clean, exit 1. Scopes can overlap; counts do not prove exploitability or independent vulnerabilities. Do not suppress findings or bypass mandatory release audit gates. First remediate direct/compatible critical dependencies, resolve using pinned pnpm, regenerate the lockfile in a network-enabled trusted environment, run frozen installation and both audits, then handle major upgrades and transitive dependencies with review. No version or lockfile was changed in this checkpoint.

[Registry job 141783692282](https://github.com/js-senpai/open-admin-js/actions/runs/46400004210/job/141783692282) reports blocked-missing: @openadminjs/auth, @openadminjs/resource, @openadminjs/core; no tag review. Historical RC1 recovery is not RC2 publication. Owner-approved trusted publisher recovery, clean registry install and exact version integrity remain required.

## M3 entry decision

Allow non-release M3 development in the draft branch while the M1 and M2 release gates remain open and visible. This is a sequencing decision, not waiver or merge approval. Preserve server authorization and Open Core styling; do not use UI visibility as permission enforcement. Begin with M3-01 Resource Form & Table UX; see [entry checklist](m3-entry-checklist.md). Prioritize remaining critical advisory remediation before any release. Keep production migrations, live provider acceptance and release operation owner-controlled.

No new runtime test was executed for this documentation-only audit. No publish, deploy, merge, workflow dispatch, migration or dependency update.
