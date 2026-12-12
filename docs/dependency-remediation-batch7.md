# Dependency remediation batch 7 — Nodemailer 10

Source run 48976154141, job 150637979196, head 5ed90c1. Strict peer resolution, frozen lockfile, actual frozen install and both API/mail typechecks succeeded. Mail tests 13/13 and API mail tests 12/12 passed (25 total). Exact runner patch applied to four files; old hunk contexts and new Git blob prefixes checked, full lock blob aca146d2ffb235e81db3e2a5478982ef2c082af5. Runner patch SHA256 52c597b0dec04305239bd237b245f8443b18a13e9b0c80e74dca748f29714f24 (not independently recomputed). Direct API and mail package dependencies now pin 10.1.4; obsolete 8.x override removed. Existing 8.x type declarations remain because typechecks passed; verify published package types and actual SMTP delivery separately. No mail was sent to a real recipient.

| Scope | Prior | Candidate |
| --- | --- | --- |
| Production | 0 critical / 15 high / 14 moderate / 0 low (29) | 0 / 11 / 0 / 0 (11) |
| Development | 0 critical / 6 high / 23 moderate / 2 low (31) | 0 / 2 / 9 / 2 (13) |

Remaining production: @graphql-tools/utils, deepmerge-ts, graphql-scalars, sharp, zod. Remaining development: css-what, deepmerge-ts, elliptic, esbuild, glob, minimatch, webpack-dev-middleware. These are audit counts, not distinct vulnerabilities or proof of exploitability.

Next candidate: upgrade brand's direct Sharp from 0.33.5 to 0.35.5 and scope the Next.js optional dependency override to next>sharp. Resolve with strict peer checks, both audits, frozen installation, brand tests and raster asset generation, then verify the actual native Sharp resolved by each Next.js app can resize SVG to PNG and encode WebP. Generated assets are confined to the disposable runner; do not commit them. Verify engine compatibility across supported Node versions and installed generated apps separately; portable npm/yarn dependency policy is still open. No auto-commit, publication, main merge, or audit suppression.
