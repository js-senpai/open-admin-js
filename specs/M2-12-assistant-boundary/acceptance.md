# Acceptance evidence

Candidate implementation and separate source review complete; runtime acceptance PENDING.

- AC-01: service opt-in/configuration and controller permission/exact-own-message regressions authored. Existing admin realm decorator retained. No HTTP integration test of auth added here.
- AC-02: transport mock covers fixed TLS hostname verification callback, DNS mixed answers and late resolution, bounded response deadline. Real DNS/TLS handshake not executed.
- AC-03: negative response scenarios cover malformed JSON, empty/multiple/oversized text, tool/function calls, reflected credential, redirect and aborted body. Fresh review added incomplete-message check and fatal UTF-8 decoding.
- AC-04: inspected AdminModule and AppShell imports and active assistant page. Legacy service/widget are not registered by these entrypoints; complete source/package reachability NOT proven. BFF fence and 64 KiB assistant body limit regression authored. No deletion or schema migration.
- AC-05: docs/assistant-security.md and changelog updated. All tests authored, NOT RUN locally: git DNS unavailable, pnpm absent. No manual workflow rerun, production data, provider calls or npm publication.

Previous M2-11 exact head 5ef5eaa36528e5e0c89110fc19c881e20af6cdf4: CI 46244952539, agent checks 46244952584, baseline 46244952609 and diagnostics 46244952552 all concluded success. This is not evidence for M2-12.

Remaining: final-head CI, actual auth/realm and live TLS/provider acceptance, distributed quotas, complete legacy source/public API reachability and data retention review. OS DNS lookup may outlive the application deadline, but no late connection is initiated.

CI at febac7e: 12/13 CI jobs passed; workspace and coverage failed on the same stalled-response fixture. The request mock overwrote the preconfigured no-response end handler; 17/18 service tests passed. The repair makes stall an explicit transport mode and asserts the request starts, stays open until the deadline and is destroyed once. Production code unchanged. New-head execution pending.
