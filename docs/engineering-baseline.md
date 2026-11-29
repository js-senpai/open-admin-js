# M0 engineering baseline — 2026-11-29

Source baseline: main 65f93f7187af2cd1ad1724dc570f269644ca5f9c. No release initiated during this work.

## Observed evidence

- PR #49 head a395c5d: [full CI](https://github.com/js-senpai/open-admin-js/actions/runs/46215992975), [agent policy Linux and Windows](https://github.com/js-senpai/open-admin-js/actions/runs/46215992985), and [security diagnostics](https://github.com/js-senpai/open-admin-js/actions/runs/46215992969) passed.
- [Registry and graph job](https://github.com/js-senpai/open-admin-js/actions/runs/46215993029/job/141200144998): five baseline tests passed, 11 candidate archives matched npm integrity, three runtime versions missing. See [release status](release-status.md). Graph discovered 25 workspace projects without cycles or unresolved scoped internal dependencies.
- [Coverage job](https://github.com/js-senpai/open-admin-js/actions/runs/46215993029/job/141200144767): frozen install passed; partial project metrics recorded below. API instrumentation failed to load its Prisma client after temporary pnpm add changed the peer layout. The ordinary API CI passed all 22 suites. Coverage is not an aggregate of installed-artifact integration tests.

| Project | Lines | Branches |
| --- | ---: | ---: |
| admin | 5.26% | 68.54% |
| web | 19.73% | 38.09% |
| brand | 25.92% | 0% |
| CLI | 59.31% | 71.45% |
| resource | 67.59% | 68.49% |
| permissions | 100% | 89.28% |
| storage | 100% | 68.75% |
| mail | 0% | 100% |
| api | 41.87% | 64.89% |

These are first-pass per-project numbers, not complete quality certification or proposed thresholds. Branch denominators can be small; consult coverage artifacts. admin-client, nest, payments have no separate test script. Prisma uses node:test; V8 runner did not measure it. notifications, queue and plugin-sdk passed type-shape tests and produced empty executable coverage. Other example projects and runtime packages are recorded in the run artifact. Follow-up [coverage job 141237679682](https://github.com/js-senpai/open-admin-js/actions/runs/46228132880/job/141237679682) confirmed the API measurement above after isolating the provider install. The remaining failure was the three type-only packages: V8 reports 0/0 lines/statements and synthetic fully covered branches/functions. The classification fix passed [baseline run 46228448600](https://github.com/js-senpai/open-admin-js/actions/runs/46228448600) on head 3b95974: both jobs succeeded. Of 25 discovered projects, 18 produced line coverage, three were type-only (N/A), three lacked a test script and one used another runner. All instrumented test commands passed.

## Next
M0-01 registry snapshot complete; release recovery is M1. M0-02 baseline evidence complete (coverage is informational; test gaps remain). M0-03 automated policy evidence passed on a395c5d, real Git hook smoke tests passed Linux and Windows in [run 46229544860](https://github.com/js-senpai/open-admin-js/actions/runs/46229544860), 12/12 on each. Final PR verification, user-local activation and native agent integration remain open. M0-04 source graph complete; compatibility policy/ADR and branch protection require maintainer review. Local full checkout/tests NOT RUN. Proceed with M1 installation and recovery only after review; do not publish without owner approval.

Follow-up: all four workflows passed at 3c40798 (CI 46229824130, policy 46229824132, diagnostics 46229824154, baseline 46229824139). M2-01 adds characterization suites for the three projects without separate test scripts plus actual mail tests; compare future measurements to this historical baseline, not a coverage threshold.
