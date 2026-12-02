# M2-09 — Trusted plugin registration conformance

AC-01: Each API surface needs its own capability: mixed routes and callbacks require both api.routes and api.hooks. Other surface capability checks remain independent.
AC-02: Stage registrations during register/onStart; publish only after both succeed. Failure leaves prior registries intact; reject registration through a retained context after startup closes.
AC-03: Preserve documented replace behavior during activation; removing a replacing plugin restores the prior resource hook chain. Reject duplicate active/in-flight plugin IDs, duplicate manifest IDs and reserved core source. Removal allows subsequent activation.
AC-04: Document the trusted in-process boundary and remaining gaps. No sandbox, external side-effect rollback, new SDK version or production plugin calls. Shutdown and module-format conformance remain follow-ups.
