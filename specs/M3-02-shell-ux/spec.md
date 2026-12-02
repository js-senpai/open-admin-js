# M3-02 — Shell and operational UX

## Scope
Preserve Open Core styling and same-origin BFF, session cookies and server authorization. First slice: workspace navigation, command search, mobile dialog, failure/retry and bounded asynchronous reads. Follow-up slices: profile/auth, settings/shared-device preferences, jobs/notifications/audit and installed browser acceptance.

## Acceptance
- AC-01: Workspace session and resource navigation load with cancellation, explicit retry and fail-closed write grants. AI discovery is optional and failure does not hide otherwise valid navigation. Preserve existing links and permissions.
- AC-02: One native modal at a time for mobile navigation or command search; accessible label, initial focus, Escape/close and focus restoration, route changes and desktop resize close mobile overlay. Keyboard shortcut remains Ctrl/Cmd+K. Preserve skip link.
- AC-03: Search is explicit, bounded to 256 characters, debounced 220ms, aborted on close/change and fenced by revision. Short input, loading, empty, error and retry are distinct. Cap returned hits at 60 and reject malformed or unsafe routes; render only known resource metadata, no stale results. No new storage or automatic write retry.
- AC-04: Existing installed browser smoke verifies mobile navigation and command-search open/close/focus and real synthetic result navigation; desktop/mobile geometry and screenshots on review checkpoint. No actual visual acceptance without execution.

- AC-05: Profile reads are cancellable on unmount/retry, stale responses cannot overwrite the visible account, malformed metadata fails closed, and loading, empty grants, error and explicit retry are distinct. Render read-only identity and grants; do not expose raw server errors in the profile.
- AC-06: Sign-out remains a same-origin BFF POST with one in-flight attempt, no automatic retry and no client token reads. On failure keep the user on the profile with a generic retryable error; on success navigate to login even if optional legacy browser storage cleanup throws.

- AC-07: Login permits only safe internal return paths, rejecting encoded separators, dot segments, control characters and authentication/internal endpoints. Failed credential, throttling, unavailable and malformed responses have bounded generic messages; concurrent submit is single-flight, no automatic retry, no token persistence. Optional SSO status is cancellable and only a successful exact enabled flag exposes the link.
- AC-08: Language settings use explicit apply/reset, preserve valid plugin-registered BCP-47 codes, validate persisted values, and reload only after verified storage success. Storage failures have an accessible retryable message. Locale and theme remain browser-wide non-sensitive preferences, not account data; disclose shared-device scope and reset path. Per-account preference isolation is deferred.

- AC-09: Jobs telemetry requires jobs.read; dispatch controls require jobs.dispatch. Unknown queue availability never displays fabricated zero counts. Recent history is capped and excludes payload/error fields. An uncertain dispatch retains the same in-memory request ID for explicit retry; terminal failures require operator review and no automatic new key is generated.
- AC-10: Notifications are loaded only with notifications.read and remain server-scoped to the current user unless the server grants the all-notifications bypass. Create, mark-read/unread and delete controls are independently permission-gated. Lists are paginated, requests are cancellable, responses are validated, mutations are single-flight and errors are generic.
- AC-11: Audit Logs remain read-only and require audit-logs.read. List and detail projections expose actor and record identifiers plus action/resource/time. Historical before/after snapshots remain withheld because they cannot be reliably sanitized retroactively; IP address and user-agent are not exposed. No new endpoint or schema.

## Non-goals
No new API, schema, dependency, token persistence, auth policy, or product-wide redesign. No instant revocation guarantee; server is authoritative. Full shell/operational milestone remains open until later slices and browser evidence.
