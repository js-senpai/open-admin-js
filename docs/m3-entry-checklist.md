# M3 entry checklist — non-release development

Source: recovered descriptions of OpenAdminJS-Audit-Roadmap-v1.0. See [M2 acceptance checkpoint](m2-acceptance-checkpoint.md) for open security and release gates. This is a development sequence; each behavior-changing slice requires its own SDD spec, tests and actual evidence.

| Slice | Scope | Exit evidence |
| --- | --- | --- |
| M3-01 Resource Form & Table UX | Inspect resource-form.tsx, resource-table.tsx and resource routes. Validation and create/edit relations; permission-aware actions/fields; sorting/filtering/paging/selection/reorder/bulk; loading/empty/error/retry; keyboard focus, labels and mobile layout. | Testing Library and installed Playwright browser behavior assertions (not pixel-only); preserve BFF, server-side authorization, hidden JSON write guard, and query bounds. |
| M3-02 Shell and operational screens | Navigation, auth, settings, profile, jobs, notifications and audit. | Accessible keyboard/mobile flows, safe errors, shared-device preference isolation where applicable; no token storage or unauthorized editing. |
| M3-03 Performance | Reproducible reference workloads, 10k/100k query fixtures coordinated with M2, measured UI/API budgets. | Record machine/provider/dataset and repeatable baseline, reject regressions above 10% for agreed metrics; no fabricated timings. |
| M3-04 Examples | Independently installable representative examples. | Clean generated/install/build/smoke evidence; distinguish local-archive from registry availability. |
| M3-05 First-time journey | Empty directory to deployment on a defined reference environment. | At least five measured attempts; target at most ten minutes, report failures and exclusions. No production deployment without approval. |

## First execution slice

Inspect the actual admin components, route entrypoints, package scripts, scoped instructions and existing browser smoke before making changes. Characterize a small vertical slice of form and table states and permissions with failing assertions, implement, rerun, and extend installed browser coverage in existing jobs. Preserve existing public resource contract and Open Core visual direction. Use real rendered screenshots only when browser execution is available; no claim of visual acceptance from static source. Keep the unresolved M2 gates tracked independently. No M3 implementation or acceptance is asserted by this checklist.

Draft development now uses [CI economy](ci-economy.md). Full installed/browser acceptance is deferred to the review checkpoint, not waived.

M3-01 AC-13 extends the existing installed Playwright smoke. The populated synthetic table/form/detail and filtered screenshots are collected in existing smoke artifacts on full review runs. No acceptance without exact-head browser evidence and human inspection; draft checks do not execute installed Playwright.

M3-02 shell candidate covers AC-01–04 in [specs/M3-02-shell-ux](../specs/M3-02-shell-ux/spec.md). Continue profile/auth, preferences and operational screens; installed browser acceptance for M3-01 and M3-02 remains open.
