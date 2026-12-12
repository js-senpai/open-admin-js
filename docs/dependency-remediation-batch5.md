# Dependency remediation batch 5 — tooling and Storybook applied

Evidence: run 48975233537, job 150635067213, source b21b5b7. Pinned pnpm 9.15.0 resolved and validated the candidate with lockfile-only/frozen lockfile-only, scripts disabled. The exact three-file runner patch was reconstructed: apps/admin/package.json (2 hunks), package.json (2), pnpm-lock.yaml (148); every old context matched and resulting Git blob prefixes matched runner output. Full blob IDs c27500bc35a33d77a3b5fe3e7b09d7eb19556d2f, 6374e6e295428b74db463caca74653bf8835d26f, ad439f3646ca75dabc92b80fb5fee845e28f5b56. Runner patch SHA256 3c9be728aeb5f8c4590343bb6e49ee4600a03c023b73690c850e293d7330a62a (not independently recomputed).

Applied Storybook/framework/addons 10.6.2, scoped Babel 7.29.6, Moment 2.31.0, brace-expansion 1.1.21 and 5.0.12, fast-uri 3.1.9, undici 7.30.1, image-size 2.0.3, pbkdf2 3.1.7, postcss-selector-parser 6.1.5 and 7.1.6, terser 5.51.3 and Vite 6.4.6 resolved from ^6.4.4. Audit comparison in one run:

| Scope | Prior | Candidate |
| --- | --- | --- |
| Production | 0 critical / 15 high / 15 moderate / 1 low (31) | 0 / 15 / 14 / 0 (29) |
| Development | 6 critical / 39 high / 67 moderate / 15 low (127) | 5 / 6 / 28 / 2 (41) |

Remaining production: @graphql-tools/utils, deepmerge-ts, graphql-scalars, nodemailer, sharp, zod. Remaining development: @vitest/mocker, css-what, deepmerge-ts, elliptic, esbuild, glob, minimatch, nodemailer, tinypool, vitest, webpack-dev-middleware. Storybook is no longer reported in either scope. Full runtime acceptance remains open: the preceding workspace job was cancelled by a newer push, and the immediate previous head's CI was still running at review; Agent policy passed. No installed Storybook build or full matrix confirmed.

## Next candidate: Vitest 4
Resolve 4.1.12 across existing Vitest devDependencies (including generated CLI template), narrow the global Vite override to the affected Vite 6 range, remove obsolete coverage.all flag while retaining explicit coverage.include. This is an isolated migration proposal, not a committed major upgrade. Verify exact registry resolution, both audits, Node engine compatibility across the supported matrix, mocks/fake timers/coverage, and the full existing workspace tests before release. Check whether tinypool disappears rather than forcing its major version. The runner only changes its disposable checkout, archives and prints candidate patch, does not push. Existing audit gates remain fail-closed. No publication or main merge.
