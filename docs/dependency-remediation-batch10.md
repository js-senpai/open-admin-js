# Dependency remediation batch 10 — Prisma deepmerge and development tooling

Source run 48977499129, job 150642246813, head afe452f. Strict peer resolution, frozen install, Prisma schema validation, generated client, schema composition check, API typecheck, five schema tests and one Prisma service test all passed. No database writes. Applied scoped @prisma/config>deepmerge-ts 8.0.0; registry engine >=16. Exact runner patch reconstructed across two files; old hunk contexts and new Git blob prefixes verified. Lock blob 4ec966f8df3ee8c5f02accb72929e6dc601102da. Runner patch SHA256 f7639d9363f61e1972dfb792ea887936dd5f869294b384994595cd18a19ca3d4 (not independently recomputed).

| Scope | Prior | Candidate |
| --- | --- | --- |
| Production | 3 high | 2 high |
| Development | 2 high / 9 moderate / 2 low (13) | 1 high / 9 moderate / 2 low (12) |

Production remaining: GHSA-7mx3-vvmw-hjmv and GHSA-c4qx-w738-7hr3 in @graphql-tools/utils. Registry metadata for patched 12.0.2 through 12.1.0 still lists promise-helpers ^2.0.0; returned 13.x releases require Node >=22.18.0. No compatible Node 20 alternative established. Do not force incompatible dependencies or suppress advisories. Runtime support change requires owner approval and coordinated ADR, manifests, docs, CLI and matrix updates.

Next candidate: scope esbuild 0.28.1 to affected 0.27.x range, webpack-dev-middleware 7.4.6 to Storybook builder, glob 14.0.6 to Nest CLI, minimatch 11.0.8 to that glob version. These are migration proposals, not established runtime-compatible overrides; inspect engine metadata before accepting. Run strict peer resolution, frozen install, audits, Nest build, Storybook build, tsx smoke and core/CLI/admin tests. Old glob 7 via flat-cache/rimraf, css-what via renderkid/css-select, elliptic via browserify-sign/create-ecdh require independent parent upgrade/removal investigation. Elliptic advisory has no patched version in audit. Inspect available parent metadata; do not force incompatible glob 14 into rimraf 3 or ignore unpatched findings. Previous head agent checks passed, workspace CI was still in progress. Portable generated scaffold policies and full release acceptance are not complete. No automatic commit, publication or main merge.
