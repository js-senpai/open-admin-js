# Dependency remediation batch 3 — critical production candidate applied

## Evidence (2026-12-12)
Source run 48974329379, job 150632129904, head d06df4e. Pinned pnpm 9.15.0 completed lockfile-only resolution with lifecycle scripts disabled, frozen lockfile-only validation and git diff --check. Exact runner diff was reconstructed with every old hunk checked by line number and every resulting Git blob matching the runner's abbreviated new hash. Original patch SHA256 reported by runner: 07ab91bf6e178e49e60d0abfdb5a3a0bfb01fa27730cf8ac50cf450b66961e1e. The full SHA256 was not independently recomputed; blob matches and hunk checks were verified.

- Next.js 15.5.29 in apps/admin and apps/web, with root override; proxy-addr 2.0.8 in root and CLI template. Lockfile blob 5421845670e319c1daf5940f64bcbcdf9e4b54a2 is exact resolver output, including importer ordering and refreshed metadata.
- Before: production 4 critical / 32 high / 32 moderate / 3 low (71); development 10 / 51 / 83 / 15 (159).
- Candidate: production 0 critical / 31 high / 27 moderate / 3 low (61); development 7 / 50 / 78 / 15 (150). This is dependency audit evidence, not application runtime or registry acceptance.
- Prior head CI and Agent engineering checks succeeded; complete matrix skipped for draft. Full installation and tests for this new head pending.

## Next resolver batch
Prepare (do not automatically commit) exact audit-informed version floors for ws 7 and 8, qs 6, multer 2, js-yaml 4, body-parser 2, browserslist 4, source-map-js 1, cross-spawn 7 and effect 3. Keep the prior multer floor policy and target same major for existing resolved versions. Use scoped overrides in the root workspace only; generated npm/yarn projects require separate portable policy and acceptance. Major upgrades (Vitest, tinypool, Nodemailer, Prisma transitive dependencies, GraphQL packages, Zod) need compatibility work and are not forced here. No advisory suppression. Existing audit failures remain failures. No publishing, deploy, main merge or manual rerun.

## Remaining release gate
Fresh clean production AND development audit, tests across supported runtimes, independent package and installed scaffold acceptance, and owner-approved publication. Candidate-only resolution is not a release.
