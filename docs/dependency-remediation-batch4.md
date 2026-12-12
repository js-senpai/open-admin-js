# Dependency remediation batch 4 — compatible workspace updates applied

## Evidence (2026-12-12)
Source run 48974926636, job 150634053011, head 62806b9. Pinned pnpm 9.15.0 successfully resolved and validated the candidate using lockfile-only and frozen lockfile-only commands with lifecycle scripts disabled. The exact runner patch contains two files: package.json (2 hunks) and pnpm-lock.yaml (63 hunks). All old hunk contexts matched and reconstructed blobs match the runner's abbreviated new hashes. Full blob IDs: b8f885ad262379549ffd41abfba3f79780693f78 and faa4da05107d464469ff22639374403581792ca6. The runner reported patch SHA256 8dae731e0160aaceac62b437bd497d12a5607e783ad6bf7c3d0e4b4c5ff65f79; full SHA256 was not independently recomputed.

Applied root workspace resolutions: ws 7.5.14 and 8.23.0, qs 6.16.1, multer 2.5.0, js-yaml 4.3.2, body-parser 2.4.0, browserslist 4.28.7, source-map-js 1.2.2, cross-spawn 7.1.1, effect 3.22.1. pnpm additionally refreshed transitive metadata/dependencies (including baseline-browser-mapping 2.11.44). These are compatible-major targets, not proof of runtime compatibility.

| Scope | Prior audit | Candidate audit |
| --- | --- | --- |
| Production | 0 critical / 31 high / 27 moderate / 3 low (61) | 0 / 15 / 15 / 1 (31) |
| Development | 7 critical / 50 high / 78 moderate / 15 low (150) | 6 / 39 / 67 / 15 (127) |

The remaining production advisory package set is @babel/core, @graphql-tools/utils, deepmerge-ts, graphql-scalars, moment, nodemailer, sharp and zod. Critical development packages still need separate work. Prior head Agent engineering checks passed; workspace CI was in progress at review. Full tests for the new commit remain pending. No release acceptance.

## Next resolver candidate
Use the same read-only runner to prepare Storybook 10.6.2 and its three existing addons/framework at matched versions, plus scoped same-major tooling fixes (Babel, Moment, brace-expansion, fast-uri, undici, image-size, pbkdf2, postcss-selector-parser, terser and Vite 6). Review exact diff, peer and engine warnings, frozen resolution and both audit scopes before applying; Storybook build and supported Node compatibility still need verification. Do not force Vitest 4/tinypool 2, Zod 4, Nodemailer 10, Sharp 0.35, Prisma-related or GraphQL major migrations without compatibility review. Generated npm/yarn projects remain a separate dependency policy/acceptance task. Existing release security gates are unchanged. No automatic commit, audit suppression, main merge or publication.
