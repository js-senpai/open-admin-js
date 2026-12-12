# Dependency remediation batch 8 — Sharp 0.35.5

Source run 48976417165, job 150638807637, head 4860d07. Strict peer resolution, frozen lockfile and installed native processing passed. Brand test 1/1 and asset generation succeeded. Both Next.js apps resolved Sharp 0.35.5 and passed SVG resize to PNG and WebP encoding/metadata checks. Exact runner patch applied to three files, old hunk contexts and new blob prefixes verified. Full lock blob 398e30704353b0e429674c9042c38b4cfced8a4e. Runner patch SHA256 a5a13e1fbcf6093fb3b3a593e4ab023a77cb438952eb37fd1f406769d3ce96ea (not independently recomputed). Direct brand dependency updated, Next.js optional dependency scoped via next>sharp. Generated assets not committed. Registry engine metadata requires Node >=20.9.0 for Sharp; advertised Node >=20 floor and fresh consumer matrix must be reconciled before release. Native processing was tested on Linux Node 22, not every supported OS/Node combination.

| Scope | Prior | Candidate |
| --- | --- | --- |
| Production | 0 critical / 11 high / 0 moderate / 0 low (11) | 0 / 5 / 0 / 0 (5) |
| Development | 0 critical / 2 high / 9 moderate / 2 low (13) | unchanged (13) |

Prior head 4860d07 workspace CI and Agent engineering checks completed successfully, draft-only release matrices skipped. Remaining production: @graphql-tools/utils (two high advisories), deepmerge-ts, graphql-scalars, zod. Next candidate targets GraphQL utils 12.0.2 for the three actual parents (@nestjs/graphql, @graphql-tools/schema, @graphql-tools/merge) and direct graphql-scalars 2.0.1. This major migration requires strict peer resolution, installed API typecheck, resolver tests and executable JSON scalar round trip with actual Nest-resolved schema package. Parent compatibility remains unproven until tested; no audit suppression, automatic commit, release or main merge. Portable scaffold dependency policy, fresh installed consumers and the full release matrix are still open.
