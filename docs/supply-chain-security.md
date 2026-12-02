# Supply-chain security — workflow slice

Every external action is pinned to a full commit SHA in the upstream repository, retaining the existing major release line. Local reusable workflows refer to files in the same commit. Checkout credentials are explicitly not persisted. Dependabot remains enabled; review upstream source and update the SHA, not just the comment. All three npm release workflows share a non-canceling concurrency group. Manual approval, main-only checks, OIDC provenance and stage-only bootstrap remain unchanged.

## Upstream references resolved on 2026-11-29

| Action | Commit |
| --- | --- |
| actions/checkout@v4 | `11d5960a326750d5838078e36cf38b85af677262` |
| actions/checkout@v6 | `d23441a48e516b6c34aea4fa41551a30e30af803` |
| actions/setup-node@v4 | `49933ea5288caeca8642d1e84afbd3f7d6820020` |
| actions/setup-node@v6 | `249970729cb0ef3589644e2896645e5dc5ba9c38` |
| pnpm/action-setup@v4 | `b906affcce14559ad1aafd4ab0e942779e9f58b1` |
| actions/download-artifact@v4 | `d3f86a106a0bac45b974a628896c90dbdf5c8093` |
| actions/upload-artifact@v4 | `ea165f8d65b6e75b540449e92b4886f43607fa02` |
| github/codeql-action/init@v4 | `915412ff23e8b7659517e607487dbeae018f2934` |
| github/codeql-action/analyze@v4 | `915412ff23e8b7659517e607487dbeae018f2934` |

## Evidence and limitations

The engineering coverage job uses the existing frozen-lockfile installation to capture the production dependency inventory and npm advisory response via pnpm. The audit exit status and stderr are retained; nonzero fails the audit step, including registry errors. This inventory is not a standardized SBOM and does not represent each installed consumer artifact. No automatic fixes or package upgrades are applied. The audit is diagnostic, not certification or approval to publish.

Remaining: triage advisories including development dependencies, produce per-artifact standardized SBOMs, review secret history and package archive content, pin container images by digest, review GitHub environments and npm trust manually. The lightweight workflow checker covers existing block-style declarations, not arbitrary YAML syntax or malicious changes to the checker itself. Required review and branch protection still matter. Action major versions and runner OS compatibility are unchanged; action runtime deprecations are a separate tested upgrade.

## Production advisory checkpoint — 2026-11-29

Exact head `ecf2de718e587bd74131275b6dd092be140d9908`, [baseline run 46246082504](https://github.com/js-senpai/open-admin-js/actions/runs/46246082504), [raw evidence artifact 15303014909](https://github.com/js-senpai/open-admin-js/actions/runs/46246082504/artifacts/15303014909). The audit returned exit 1, empty stderr and valid JSON: 82 counted findings (4 critical, 37 high, 38 moderate, 3 low), 75 unique advisories across 21 packages. Reachability is not established by these counts. CI, agent checks and runtime diagnostics succeeded on that head; engineering baseline failed correctly.

| Package | Observed versions | Reported minimum remediation target across findings |
| --- | --- | --- |
| next | 15.5.18 | 15.5.29 |
| proxy-addr | 2.0.7 | 2.0.8 |
| nodemailer | 8.0.7 | 10.1.4 |
| multer | 2.1.1 | 2.5.0 |
| sharp | 0.33.5, 0.34.5 | 0.35.5 |
| js-yaml | 4.1.1 | 4.3.2 |
| ws | 7.5.10, 8.20.0 | 7.5.11 / 8.21.0 |
| qs | 6.14.2, 6.15.1 | 6.16.1 |
| @graphql-tools/utils | 11.1.0 | 12.0.2 |
| graphql-scalars | 1.25.0 | 2.0.1 |
| deepmerge-ts | 7.1.5 | 8.0.0 |
| zod | 3.25.76 | 4.6.6 |
| effect | 3.21.0 | 3.22.1 |
| body-parser | 2.2.2 | 2.4.0 |
| @babel/core | 7.29.0 | 7.29.6 |
| baseline-browser-mapping | 2.10.23 | 2.11.0 |
| browserslist | 4.28.2 | 4.28.7 |
| moment | 2.30.1 | 2.31.0 |
| nanoid | 3.3.11 | 3.3.18 |
| postcss | 8.5.12 | 8.5.23 |
| source-map-js | 1.2.1 | 1.2.2 |

Critical advisory IDs: GHSA-p293-qw3h-jr36, GHSA-2xp9-vwfh-vxw4, GHSA-2464-fhr4-w9xw (Next.js), GHSA-jqcg-44mw-7w3h (proxy-addr). Targets are derived from the artifact, not independently verified registry versions or compatibility approvals. Start with Next.js within its existing major and proxy-addr within its existing major, regenerate the lockfile using pnpm 9.15.0, rerun frozen install and both audits, then isolate major upgrades and native binary changes in separately reviewed changes. Do not hand-edit lockfile integrity fields or force major transitive overrides without compatibility evidence. Local registry/checkout DNS and pnpm availability block regeneration in this environment.

The existing coverage job now also audits development dependencies even after a failed production audit; each report retains raw JSON, stderr, original exit status and a bounded-field diagnostic summary. Both audit steps fail on findings, invalid responses or nonzero command exit. No new runner, automatic fixes or suppressed advisory.

## Installed runtime consumer SBOM

The existing runtime smoke now captures a CycloneDX production dependency graph using npm sbom after its successful local-archive install and smoke test. The graph must include every candidate name and version from the verified runtime manifest. The report is written alongside the archives as runtime-consumer.cdx.json and collected by the existing runtime artifact upload. No new runner or dependency install is introduced. This is the tested combined consumer's resolved graph, not an independent dependency resolution per artifact, a file inventory, or a signature. CLI dependency graph, per-artifact SBOM, secret scanning, schema validation and release enforcement remain open.

## Runtime archive-set integrity

The installed smoke, normal runtime publication and stage-only bootstrap share a preflight for the exact 13 expected runtime package names and tarball filenames. It requires SHA-256 checksums, regular files, bounded reads (1 MiB manifest, 128 MiB per archive), valid version syntax and dependency-map shape. Extra or missing tarballs fail; non-tarball evidence sidecars are allowed. SHA-512 integrity for immutable npm version comparison is derived from the same verified bytes. Existing release approval, selection, ordering and registry checks remain. This is a check of a trusted CI artifact directory with no concurrent writer, not a tar-member inspection, signature or secret scan. Container digest resolution remains blocked locally by registry DNS; no unverified digest was introduced.

## Runtime member preflight

The shared archive-set validator now inspects checksummed bytes without extracting them. It accepts only the runtime packer's regular USTAR layout, bounded to 128 MiB expanded data and 20,000 files per archive. Paths must be portable, unique (case-insensitive), non-conflicting and within the expected package roots. Extended headers, links, unexpected roots and malformed or truncated archives fail closed. Embedded package name, version and dependency map must match the manifest; scripts and bundled dependency declarations are rejected. This is intentionally not a general-purpose tar parser, a content/secret scan, signature or independent provenance check. Actual runtime packaging compatibility remains a required CI gate.

## Reachable Git history credential preflight

Run `node scripts/ai/secret-history.mjs` from a full checkout. The existing Linux agent-policy job runs the same command after fixture tests, using its existing full-depth checkout. It scans unique reachable Git objects from HEAD and locally available refs, including historical blobs, binary content, commit messages, annotated tags and tree entries, without replacement objects. It recognizes a limited set of private-key headers and GitHub, AWS, Stripe and npm credential patterns. Output contains only counts, rule IDs, object IDs and object types; never matched values, names, messages or Git stderr. Exit 0 means no recognized patterns in the scanned objects; 1 means findings; 2 means incomplete. Limits: 100,000 objects, 16 MiB per object, 512 MiB total and a 120-second Git command deadline; no silent skipping on limits, shallow or missing objects.

Investigate findings privately in a trusted checkout, treat any actual exposure as requiring owner-directed revocation and incident review, and do not print secrets or rewrite history automatically. False positives are possible; no blanket allowlist is provided. This is a dependency-free first-pass scanner, not a comprehensive secret detection service. It cannot cover unfetched refs, unreachable objects, external LFS data, submodule repositories, encoded/obfuscated secrets or arbitrary passwords. Broader provider rules, historical remote coverage and release artifact content scanning remain open.

## Per-artifact CycloneDX evidence

The runtime-packages job projects the existing npm CycloneDX 1.5 installed consumer graph into 13 documents named after the corresponding verified tarball plus .cdx.json. The CLI pack job generates openadminjs.cdx.json from a separate temporary consumer with npm install --package-lock-only --ignore-scripts and npm sbom --package-lock-only. No new runner or project dependency is introduced; CLI lock resolution may access the configured registry. Both require the direct component name, version, install path and SHA-512 to match the actual archive. Each document contains its root component and only reachable dependency nodes, rejecting duplicate references and missing edges. The combined runtime graph is retained.

These are platform- and resolution-specific npm dependency inventories, not independent runtime installations or a complete inventory of generated CLI templates, optional dependencies on every platform, bundled files or development dependencies. The CLI graph is lock-resolved rather than installed; it need not equal the later scaffold smoke graph. Full CycloneDX schema validation, secret scanning of published archive contents, signing/attestation, release-side verification and advisory remediation remain separate gates. A successful SBOM is not release approval.

## Published archive credential preflight

The existing runtime member validator now scans bounded decompressed archive bytes and rejects selected sensitive member names before smoke, staging and publishing. The CLI pack job and the CLI publish job run the same credential/path checks, require one regular openadminjs tarball and an exact SHA256SUMS line, and inspect a bounded GNU tar listing without extracting files. The scanner shares the history scanner's recognizable private-key headers and provider-token patterns in raw bytes, including binary members and tar metadata. It rejects private-key file extensions, common credential files/directories and .env variants except the existing .env.example and .env.production.example names. Example contents are still scanned. Errors from the scanner report only a rule ID or a generic failure. CLI listing is Linux/GNU tar specific; non-ASCII escaped paths fail closed. Compressed and expanded sizes are bounded to 128 MiB, CLI listing to 8 MiB and 20,000 members, with a 30-second listing timeout. Existing CLI structural checks and runtime strict USTAR validation remain in place.

This is a limited first-pass pattern scan, not a general CLI tar structural validator, archive signature, comprehensive secret detection, or protection against a concurrent writer. Nested compressed archives, arbitrary passwords, encoded/obfuscated credentials, unrecognized providers and all possible confidential filenames are not covered. No automatic credential revocation or publication is authorized.

## Immutable container image references

Official Docker Hub tag API metadata retrieved on 2026-11-29 reports OCI image indexes for the existing tags, each containing linux/amd64 and linux/arm64 manifests. Use the index, not a single-platform digest.

| Tag | Index digest | Upstream metadata |
| --- | --- | --- |
| `postgres:16` | `sha256:ce81150802644ddfac1db4da9e63be6f2a3818aa6ee98a7a28838aeea65dc37a` | [Docker Hub tag API](https://hub.docker.com/v2/repositories/library/postgres/tags/16) |
| `redis:7` | `sha256:6b645a37f49b0546582468706b32e71a8b7fbb5ba4583d0f9e27a8004716b738` | [Docker Hub tag API](https://hub.docker.com/v2/repositories/library/redis/tags/7) |
| `mysql:8` | `sha256:8c233bad33d520a7aae1c1e619c3a9775f4a1ba2d463d692fada04ec7f40be00` | [Docker Hub tag API](https://hub.docker.com/v2/repositories/library/mysql/tags/8) |
| `node:22-bookworm-slim` | `sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb` | [Docker Hub tag API](https://hub.docker.com/v2/repositories/library/node/tags/22-bookworm-slim) |

The existing CI service images, database matrix and legacy Docker runs, root Dockerfile and both Compose files use tag@digest references. The existing Linux/Windows agent job checks the current block YAML, FROM and docker run command patterns, including the CI matrix indirection. This is a scoped static guard, not a general parser, signature check or vulnerability scanner. It permits the existing empty SQLite matrix field; review changes to matrix structure and unusual syntax separately. To refresh a digest, resolve the official index using `docker buildx imagetools inspect IMAGE:TAG`, review the update and supported platforms, change all matching references together and run the database matrix, Compose startup and Docker build. No automatic refresh or floating fallback. Actual image pulls, image build and Compose startup were not run locally; Docker and direct registry DNS were unavailable. OS packages installed by apt and any external/generated deployment configuration remain outside this gate.

## Mandatory release advisory gate

All three manual release workflows require the existing reusable CI checks job to pass separate production and development pnpm audits on the frozen workspace. The workflow_call input defaults to true and all three callers explicitly enable it; workflow_dispatch also enforces the check. Ordinary pull requests and main push CI retain the existing diagnostic baseline rather than adding duplicate network audits. The release gate rejects findings at any reported severity, nonzero exits, malformed reports, missing tools, timeouts and output over 32 MiB per command. Both scopes are attempted (120-second timeout each); only scope, status, exit code and counts are logged. No raw registry response or stderr is printed. The release job's existing needs: validate dependency prevents publication or staging when validation fails. No new runner, package install, audit suppression, or manual workflow execution. This checks the workspace dependency graph, not all independently resolved consumer graphs or npm environment configuration; advisory remediation and actual release acceptance remain open. Do not bypass the gate to release an RC.

## Resolved consumer release audits

The existing CLI candidate SBOM resolution and combined runtime consumer installation each require a clean production npm audit when the reusable release validation gate is enabled. Both audit their own package-lock.json with npm audit --omit=dev --package-lock-only --json against the public registry, before artifact upload. The npm v2 result must contain consistent severity totals, no vulnerable packages and exit zero. Missing tools, malformed output, nonzero exit and timeouts fail closed. Only structured status and counts are printed; no registry details. Commands have a 120-second timeout and 32 MiB output limit. The runtime audit runs before executing the installed smoke; the CLI audit runs after lockfile-only resolution with lifecycle scripts disabled. Ordinary PR CI runs the helper regression tests but does not add network audits. This reuses existing jobs and lockfiles, not a new install or independent resolution per package. Generated scaffold dependency graphs and future consumer resolutions remain outside this check. No release approval.

## Generated scaffold release audits

Release validation now audits both production and development dependencies of the generated pnpm workspaces in the existing PostgreSQL, MySQL, SQLite and external-runtime scaffold jobs. Each uses the actual lockfile created by the existing installation before database initialization or build. The helper requires nonempty regular package.json, pnpm-workspace.yaml and pnpm-lock.yaml in the supplied directory and rejects linked markers. Both scopes use the public registry, the existing bounded redacted audit runner and fail-closed result handling. Ordinary PR CI runs standalone regressions without additional network audits. There is no additional runner or installation. This is a check of those four resolutions, not future installations, all provider configurations, or npm/Yarn generated workspaces. Advisory remediation, live registry validation and release approval remain open.
