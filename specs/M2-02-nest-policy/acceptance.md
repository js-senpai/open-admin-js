# Evidence

Regression tests authored first at 3597aa6; local RED execution not run. Implemented bounded JSON projection and reserved-prefix query, bumped only affected runtime and CLI versions and isolated historical RC1 audit. CI and installed provider matrix pending. No npm publication, migration or deployment. Review JSON editor semantics before claiming arbitrary nested authorization or safe round-trip writes.

Fresh review found a destructive round-trip risk: admin form submits unchanged JSON. Added unchanged JSON omission and server-side denial of replacement if existing JSON was redacted/unreadable; re-read in serializable transaction. Added service and installed-smoke checks. CI pending. Existing before-hook side effects and dedicated authorized nested editors remain separate.

Run 46231567652 at a4057cb: all unit/build, CLI, migration and independent runtime jobs passed. All three DB smoke jobs and external-runtime smoke reached the GraphQL settings assertion after successful REST scope/redaction and protected JSON write checks. GraphQL failure not diagnosed by prior assertion. Global ValidationPipe has whitelist/forbidNonWhitelisted and ArgsType DTOs lacked class-validator decorators; this is a concrete validation defect and likely cause, pending new installed smoke. Add validation regression and explicit DI; do not weaken the assertion.

Final evidence: GraphQL DTO validation fix passed full CI 46235027008, including PostgreSQL/MySQL/SQLite and external-runtime installed smoke. Combined payment head 279aaec also passed all workflows (CI 46235176330, baseline 46235176310). Nest line/branch coverage 94.76/86.09. Generic JSON projection and protected-write contract validated; remaining custom-hook and nested authorization limitations are documented.
