# Acceptance

- AC-01 / AC-02: PASS on exact ecf2de7 head for agent workflow and static workflow policy; main/release unchanged.
- AC-03: FAIL (security gate): real production audit exit 1; 82 findings, 75 unique advisories. Raw artifact 15303014909 from run 46246082504.
- AC-04: PARTIAL: documented upstream pins and advisory remediation targets; SBOM, secret history, digest pins and release review pending.
- AC-05: local standalone Node 22.16.0 summary tests 4/4, exit 0. Real downloaded report classified not-clean, exit 1 as expected. New workflow execution NOT RUN locally: repository DNS unavailable, pnpm absent. Exact new head CI pending. No release authorization.

- AC-06: local npm 10.9.2 offline fixture packed and installed an unscoped and a scoped package, and generated CycloneDX output with the expected identity and dependency graph. Actual combined runtime registry-backed installation and new-head CI NOT RUN locally (checkout DNS unavailable, pnpm absent). No release approval.

- AC-07: standalone Node 22.16.0 RED import failure before implementation; GREEN 6/6 synthetic archive-set fixtures. Full installed smoke, actual registry publication/staging and new-head CI NOT RUN locally. No release authorization.

- AC-08: local Node 22.16.0 RED missing-module failure, then 12/12 member and archive-set tests GREEN; includes actual offline npm 10.9.2 pack. Additional Prisma-style offline pack with schema, empty dependencies and LICENSE passed. Full 13 actual artifacts and exact-head CI NOT RUN locally: GitHub DNS and pnpm unavailable. No publication or staging. Narrow USTAR support requires the actual runtime pack smoke before acceptance.

- AC-08 exact head 4ff2d16: CI 46255098008, agent 46255097863 and diagnostics 46255097921 passed; engineering baseline 46255097890 failed. Installed runtime slice verified by CI; not release approval.

- AC-09: local Node 22.16.0 / Git 2.47.3 RED missing module then GREEN 8/8 real disposable Git history tests, including removed credentials, binary blobs, tags, replacement refs and missing objects. Actual repository scan and new-head CI NOT RUN locally (GitHub DNS unavailable, pnpm absent). No remediation, history rewrite, credential verification or release.

- AC-09 exact head 3b87962: CI 46257743474, agent 46257743494 and diagnostics 46257743483 passed; engineering baseline 46257743515 failed.
- AC-10: Node 22.16.0 / npm 10.9.2 RED missing module then GREEN 7/7 projection tests using real offline npm tarballs and installation; separate offline lockfile-only npm SBOM fixture generated successfully. Actual CLI integration, all 13 real runtime projections, complete CycloneDX schema validation and exact-head CI NOT RUN locally. DNS and pnpm unavailable. No release authorization.

- AC-10 exact head 3830642: CI 46258810916 and diagnostics 46258810930 passed; engineering baseline 46258810867 failed; agent 46258810899 failed on unmapped AC-10 on Linux and Windows. The Linux history scan returned 3070 objects, 1451 blobs, no recognized findings. AC-10 mapping restored in e67be90; new-head policy CI pending.
- AC-11: local Node 22.16.0 / npm 10.9.2 RED missing module, GREEN 7/7 standalone archive tests using real offline npm pack and GNU tar, including rerun with shared rules. Added runtime integration assertion, not run locally. Actual CLI and 13 runtime archives, complete policy checks and exact-head CI NOT RUN locally (checkout DNS and pnpm unavailable). No publication or staging.

- AC-12: local Node 22.16.0 RED missing module, GREEN 6/6 scoped policy fixtures. Official Docker Hub tag API returned all four OCI index digests with Linux amd64/arm64 metadata. Existing CI/root Dockerfile/Compose image references pinned; exact-head policy CI, Docker pulls/build and Compose startup NOT RUN locally (Docker and registry DNS unavailable). No release authorization.

- AC-11 exact head a3f7cbf: agent 46259861323 and diagnostics 46259861318 passed; baseline 46259861296 and CI 46259861322 failed. CLI pack job 141336837635 rejected the archive during preflight; dependent DB/scaffold jobs skipped. Reproduced the checksum mismatch using actual offline npm pack and GNU sha256sum ./archive: the verifier expected a bare basename. Local RED/GREEN 1/1 regression now accepts only the exact basename or ./basename with matching hash and one line, rejecting traversal, absolute/nested paths and duplicate lines. Full actual CLI candidate and new-head CI pending.

- AC-13: authored regression fixtures; RED missing implementation in local Node 22.16.0. Release-side acceptance pending.

- AC-13: GREEN 4/4 standalone Node 22.16.0 regression tests; missing pnpm returned exit 1 with both scopes unavailable. Exact-head e5e887d CI 46261488464, agent 46261488404 and diagnostics 46261488428 passed; baseline 46261488398 failed. New workflow and real registry audit not executed locally; DNS and pnpm unavailable. No dispatch, publication or stage.

- AC-14: standalone Node 22.16.0 RED missing module, GREEN 5/5 fixtures; npm 10.9.2 help confirms package-lock-only audit support. Actual CLI/runtime registry audit and release workflow acceptance NOT RUN locally (GitHub/npm DNS unavailable, pnpm absent). Prior exact head ffd6b9e: CI 46262508184, agent 46262508215 and diagnostics 46262508195 passed; baseline 46262508193 failed both audit steps. No manual dispatch or release.

- AC-15: local Node 22.16.0 RED missing module then GREEN 4/4 disposable workspace regression fixtures; actual CLI with absent pnpm returned exit 1 and both scopes unavailable. GitHub and npm registry DNS unavailable, pnpm absent. Actual generated workspaces, live registry audits and new-head CI NOT RUN locally. Existing CI jobs reused; no release dispatch or lockfile changes.
