# M2 security review — candidate, not release approval

Reviewed source and recorded CI for M2-02 through M2-08. Previously successful full CI at b130a1f included five real PostgreSQL lifecycle rollback tests. BFF head 39fba9a passed all four installed smoke jobs, but workspace lint failed on NextRequest test typing. M2-08 fixes that fixture and adds bounded authentication proxies. Final combined CI is required before marking this slice accepted.

| Area | Evidence / remaining boundary |
| --- | --- |
| Generic Nest response | CI 46235176330 passed REST/GraphQL across three providers; sensitive-key projection is not arbitrary nested RBAC. Dedicated authorized editors remain needed. |
| Query bounds | CI 46238203405 passed; limits not load-tested. |
| Payments | CI 46235176330 passed; adapter signature tests synthetic, Store restricted to test profile. Live reconciliation and durable idempotency remain release gates. |
| Mail | CI 46235935983 passed; raw caller HTML trusted; live SMTP and TLS not verified. |
| Lifecycle | CI 46238535181 passed five actual PostgreSQL rollback tests. External I/O and custom actions/media/API hooks remain outside rollback; outbox needed. |
| BFF | CI 46239468229 installed flows passed, test typing failed; combined acceptance pending. Auth login body 16 KiB /15s, upstream auth JSON 64 KiB /30s. No live IdP. Generic response stream quota and reverse proxy resource limits remain operator concerns. |
| Plugin trust | In-process trusted code is not a sandbox. Do not advertise sandbox isolation; trusted plugin review/capability enforcement requires separate acceptance. |
| Preferences | Browser localStorage is per-resource; no tokens or private records stored there by design. Per-user preference isolation and shared-device behavior remain UX/security follow-up. |
| Assistant | Opt-in read-only service; fixed DNS/HTTPS deadline, strict text-only response and BFF route fence candidate. Mock/full CI and complete legacy reachability remain open. |
| Release | Historical RC1 registry recovery incomplete (auth/resource/core missing); RC2 source candidates unpublished. No promotion of latest, deploy or main merge without owner approval. |

The implemented slices do not imply a complete security audit or production readiness. Require final green CI, independent review of all changes, package version/integrity verification, actual provider acceptance where enabled, and explicit owner release approval. Existing mock-based tests and CI coverage are evidence of tested behavior, not guarantees against all vulnerabilities. Prior audit roadmap remains authoritative; unresolved items must not be removed or silently counted as done. 

## Later exact-head checkpoint

The historical review above is supplemented by [M2 acceptance checkpoint — 2026-11-30](m2-acceptance-checkpoint.md): all 13 CI jobs passed at 6351802, including disposable PostgreSQL and Redis fixtures. The original seven roadmap groups are mapped to seventeen implemented specs. Release remains blocked by production/development advisories, registry recovery and outstanding acceptance; M3 development may proceed without release approval.
