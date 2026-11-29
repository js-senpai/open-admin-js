# Runtime security follow-ups (M2)

Source review at 3c40798. Characterization tests are not proof that the following defects are fixed. Runtime behavior changes require new package versions and compatible dependent versions; do not publish changed historical RC bytes.

| ID | Priority | Source observation | Acceptance for remediation |
| --- | --- | --- | --- |
| M2-NEST-01 | High | sanitizeRecord only filters top-level fields; relation/JSON objects may retain nested sensitive names or fields governed by another resource. | Define explicit nested authorization/redaction contract; preserve Date/Decimal and approved JSON semantics; test REST/GraphQL, lists and details with denied relation fields. |
| M2-NEST-02 | High | systemScope settings prefix query uses startsWith ai. while record/write checks lower-case; PostgreSQL and other providers may differ. | Test case variants on three DBs and exclude reserved records before counts/pagination; preserve ordinary settings. |
| M2-NEST-03 | Medium | search applies contains to any searchable field, coercion accepts arbitrary strings/numeric syntax, lists are unbounded. | Validate field/operator compatibility and input bounds; negative tests by provider; no silent permission bypass. |
| M2-MAIL-01 | High | built-in templates interpolate raw values and URL attributes; inherited properties can resolve via dotted lookup. | Preserve documented plain-text renderTemplate compatibility; define escaped HTML and validated URL rendering for built-ins, own-property traversal; negative tests for HTML injection and unsafe URLs. |
| M2-MAIL-02 | Medium | SMTP joins address arrays into strings, which loses structured address objects; lazy transport initialization may race. | Preserve typed recipient arrays, test mixed addresses/attachments, errors and concurrent initialization with mocked transport. |
| M2-PAY-01 | High | metadata spread can override orderId; mock webhook defaults missing type to success and accepts unsigned JSON. | Reserve authoritative order ID, restrict mock to approved dev/test paths, reject invalid events and verify signatures/idempotency in app service. |
| M2-PAY-02 | Medium | mock checkout appends ? even when URL contains a query; refund amount truthiness can omit zero. | Validate checkout URL and refund amounts, test malformed inputs and explicit zero policy without real payments. |
| M2-ADMIN-01 | Medium | preferences are per-resource localStorage keys, not per-user/realm. | Decide whether user scoping/reset is needed, preserve allowed-field filtering and SSR; never store auth tokens or private records. |

Proposed order: Nest ownership/redaction and query contract; payment identity/webhook boundaries; mail escaping and structured addresses; preferences UX. Confirm affected call sites and threat models before changing public semantics. Track separate acceptance specs and version decisions. No live SMTP/Stripe calls, production migration or publication.
