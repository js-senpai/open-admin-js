# Verified release status — 2026-11-29

Snapshot, not a live registry feed. Evidence: [registry audit run 46215993029](https://github.com/js-senpai/open-admin-js/actions/runs/46215993029/job/141200144998), PR #49 head a395c5d. Original archives from successful CI/publish run [45856669005](https://github.com/js-senpai/open-admin-js/actions/runs/45856669005) were downloaded, checked against SHA-256 manifests and compared with public registry dist.integrity (SHA-512).

| Package | Candidate | latest | next | Integrity |
| --- | --- | --- | --- | --- |
| openadminjs | 0.3.0-rc.1 | 0.2.0 | 0.3.0-rc.1 | match |
| @openadminjs/resource | 0.2.0-rc.1 | 0.0.0-stage | absent | not public |
| @openadminjs/core | 0.2.0-rc.1 | 0.0.0-stage | absent | not public |
| @openadminjs/auth | 0.2.0-rc.1 | 0.0.0-stage | absent | not public |
| @openadminjs/permissions | 0.2.0-rc.1 | 0.0.0-stage | 0.2.0-rc.1 | match |
| @openadminjs/plugin-sdk | 0.2.0-rc.1 | 0.0.0-stage | 0.2.0-rc.1 | match |
| @openadminjs/storage | 0.2.0-rc.1 | 0.0.0-stage | 0.2.0-rc.1 | match |
| @openadminjs/queue | 0.2.0-rc.1 | 0.0.0-stage | 0.2.0-rc.1 | match |
| @openadminjs/notifications | 0.2.0-rc.1 | 0.0.0-stage | 0.2.0-rc.1 | match |
| @openadminjs/mail | 0.2.0-rc.1 | 0.0.0-stage | 0.2.0-rc.1 | match |
| @openadminjs/payments | 0.2.0-rc.1 | 0.0.0-stage | 0.2.0-rc.1 | match |
| @openadminjs/nest | 0.2.0-rc.1 | 0.0.0-stage | 0.2.0-rc.1 | match |
| @openadminjs/admin-client | 0.2.0-rc.1 | 0.0.0-stage | 0.2.0-rc.1 | match |
| @openadminjs/prisma | 0.2.0-rc.1 | 0.0.0-stage | 0.2.0-rc.1 | match |

## Consumer guidance

The stable CLI channel is distinct from V2. The V2 runtime registry set is incomplete; do not recommend registry mode or unqualified runtime installs. Source and verified local-archive mode are the candidate testing paths. Presence of a version is not proof that dependency closure installs. In particular core requires resource, and plugin-sdk and nest require core.

## M1 recovery checklist (operator approval required)

1. Re-query registry and verify the original historical archives have not expired. Confirm existing versions match; stop on any integrity mismatch, unavailable response or missing reference archive.
2. Inspect the package-specific trusted publisher configuration and permissions for resource, core and auth. Registry metadata cannot establish why these versions are missing.
3. Review a main-only approved recovery workflow using the original checksummed archives, not a rebuild presumed byte-identical. Select only the still-missing versions; resource precedes core. Never republish existing immutable versions or promote prereleases to latest.
4. After explicit approval, use the approved publication path and verify every exact version, integrity and next tag; then exercise a clean registry-based consumer and generated project. Existing publisher supports selection but its ordinary workflow rebuilds artifacts; review original-artifact recovery before executing.
5. Leave stage placeholders/latest unchanged until a separate stable release is reviewed. Update docs, release notes and llms.txt after actual acceptance.

No npm publication, tag changes, token configuration, or deployment were performed by this audit.

## Read-only recovery preflight

Engineering baseline CI now runs scripts/ai/registry-consumer.mjs against the fresh registry snapshot and original historical manifest. Its recovery.json records the dependency-first still-missing subset, tag drift and registry-smoke status. A successful preflight with blocked-missing or blocked-tags is **not** release acceptance. Once every candidate and next tag matches, it installs exact versions into a fresh temporary consumer, verifies the lockfile and runs the public imports plus CLI help. Full scaffold/database acceptance remains a separate M1 gate. Do not use historical artifact recovery to assert provenance for a different commit; the maintainer must choose a truthful supported publication/provenance path. No publishing workflow is changed by this preflight.

First preflight result: [run 46228609800, registry job](https://github.com/js-senpai/open-admin-js/actions/runs/46228609800/job/141239143090) passed 12 combined tests and reported blocked-missing, order auth → resource → core, no tag drift on the already-matching versions. Actual registry consumer smoke was not run. This confirms the current blocker, not permission to publish.

CLI generation is tested independently of missing runtime packages: CI installs the exact verified public CLI only, generates pnpm/npm/yarn projects with --runtime registry --no-install, and verifies root/dependency pins, aliases, overrides and absent runtime source/archive paths. A passing generation check does not imply the generated project can install or run. Registry consumer lock verification also rejects mismatched nested copies of candidate packages.

Published CLI generation verified in [run 46229824139](https://github.com/js-senpai/open-admin-js/actions/runs/46229824139/job/141242911352): 14/14 policy and recovery tests passed; pnpm, npm and Yarn registry generation-only passed. Runtime install remains blocked on the same three absent versions. No publication performed.

## Source RC2 versus historical RC1

M2-02 changes Nest response/settings policy; its version is bumped to 0.2.0-rc.2 and the CLI bundle to 0.3.0-rc.2. These source candidates are not published. The read-only recovery workflow deliberately continues auditing the original RC1 versions from run 45856669005; registry.json separately records current sourceVersions. A matching historical archive does not validate RC2. Do not publish RC1 as a security fix or promote RC2 before a separate complete release acceptance and owner approval.

M2-03 bumps payments to 0.2.0-rc.2; unpublished CLI RC2 includes updated runtime pins. Payment validation changes are incompatible with previously accepted unsafe input; RC1 registry recovery remains historical and does not ship these fixes.

M2-04 bumps mail to 0.2.0-rc.2. Built-in HTML templates escape placeholders and require HTTPS or loopback HTTP links; raw renderTemplate remains raw text substitution, not HTML sanitization. SMTP preserves address objects and rejects unsupported attachment access. RC2 candidates remain unpublished.

M2-05 further hardens unpublished Nest/CLI RC2 query contracts. New request bounds and stricter scalar/operator/date validation are documented in specs/M2-05-query-boundary; historical RC1 recovery unchanged.

M2-06 changes bundled API lifecycle semantics (unpublished CLI RC2). Lifecycle ctx.prisma is a transaction client; after hooks run before commit and may no longer perform independent external effects. See docs/resource-lifecycle-transactions.md. No runtime dependency or schema version change.

M2-07 hardens the bundled admin BFF contract in unpublished CLI RC2. Only JSON and dedicated file attachments are supported; custom plugin routes returning active HTML or other media need a separate isolated delivery route. No npm publication.

M2-08 adds bounded authentication proxy requests/responses (login 16 KiB/15s; upstream JSON 64 KiB/30s), safe token checks, generic error responses, no-store/no-referrer and defensive OIDC callback validation. Prior BFF test constructor type fixed. Combined CI pending; no production IdP/SMTP/payment acceptance or publication. See docs/m2-security-review.md.

M2-10 bumps storage to 0.2.0-rc.2; unpublished CLI RC2 picks up the new exact version. Historical RC1 integrity recovery unchanged.

## 2026-11-30 release gate checkpoint

At 6351802, [registry preflight](https://github.com/js-senpai/open-admin-js/actions/runs/46400004210/job/141783692282) still reports blocked-missing auth/resource/core. Both dependency audits returned not-clean/exit 1 (82 production and 160 development findings, overlapping scopes). Ordinary PR CI passed 13/13 jobs; release-only audit execution was skipped by design. Release remains blocked. See [M2 acceptance checkpoint](m2-acceptance-checkpoint.md). No publication or promotion.
