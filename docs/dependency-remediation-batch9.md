# Dependency remediation batch 9 — Zod and independent GraphQL scalars

Source run 48977195128, job 150641306911, probe bcaa339. Strict peer resolution, frozen install, API and admin typechecks, 107 API tests and 155 admin tests passed (262 total); 9 integration tests skipped, executable JSON scalar round trip passed. Exact patch applied to three files, old hunk contexts and new blob prefixes verified. Full lock blob c7d8ac474285837d955995003b4e73f0bef86869. Runner patch SHA256 0d6a8297a7c13f9115e2c0cf1b91268bf683ff602ee7297a077bcecc591b8777 (not independently recomputed). Zod 4.6.6, form resolvers 5.2.2 and graphql-scalars 2.0.1 applied without changes to validation source. Prior head e0d72fc workspace CI succeeded; release matrix skipped.

Production 5 high -> 3 high (0 critical, moderate or low); development unchanged at 13 (0 critical, 2 high, 9 moderate, 2 low). Remaining production: two @graphql-tools/utils advisories and one deepmerge-ts advisory.

## Runtime compatibility blocker
Registry metadata confirms @graphql-tools/utils 12.0.2 requires @whatwg-node/promise-helpers ^2.0.0, and every returned release in that range (2.0.0, 2.0.1, 2.0.2) declares Node >=22.15.0. Do not apply the previously tested utils patch to a Node 20 contract or force an incompatible 1.x dependency. Investigate newer patched utils metadata; absent a supported alternative, propose Node 22.15+ with explicit owner approval, ADR and coordinated runtime/CLI/docs/consumer matrix changes. Sharp separately requires >=20.9.0. No engine bypass or advisory suppression.

## Next candidate
Scope deepmerge-ts 8.0.0 to its actual parent @prisma/config. Check registry engines/exports, strict peer resolution, frozen install, both audits, Prisma validation, generated client, schema composition checks and existing Prisma service tests on disposable runner; no database writes. Inspect newer patched GraphQL utils registry metadata independently. If candidate engine or API incompatibility remains, do not apply. Full runtime/consumer matrix, database integration, portable scaffold overrides and release acceptance remain open.
