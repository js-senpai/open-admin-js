# M2-01 — Runtime contract characterization

Add executable characterization for nest, mail, payments and admin-client before hardening their public behavior. No runtime source, dependency version or published archive changes; the existing registry recovery targets historical bytes.

## Acceptance
- AC-01: Nest tests cover field permissions, writable-field restrictions, reserved settings, ownership, audit redaction, query operators/coercion, DB-provider search and exception mapping.
- AC-02: Mail tests exercise real template and mock driver behavior, plus SMTP adapter with mocked transport (no network).
- AC-03: Payments tests cover mock behavior, factory validation and actual Stripe SDK webhook signature verification using synthetic local data; no live calls.
- AC-04: Admin-client tests cover browser preferences, stale/corrupt storage and SSR.
- AC-05: Ordinary CI and per-project coverage run the new suites; no new runtime dependencies or scaffold test scripts. Document known unremediated risks separately from passing characterization.

## Non-goals
No behavioral security fix in this slice. Plan changes requiring new runtime/CLI versions separately; never publish changed immutable RC bytes. No live SMTP/Stripe or production database.
