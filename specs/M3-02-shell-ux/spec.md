# M3-02 — Shell and operational UX

## Scope
Preserve Open Core styling and same-origin BFF, session cookies and server authorization. First slice: workspace navigation, command search, mobile dialog, failure/retry and bounded asynchronous reads. Follow-up slices: profile/auth, settings/shared-device preferences, jobs/notifications/audit and installed browser acceptance.

## Acceptance
- AC-01: Workspace session and resource navigation load with cancellation, explicit retry and fail-closed write grants. AI discovery is optional and failure does not hide otherwise valid navigation. Preserve existing links and permissions.
- AC-02: One native modal at a time for mobile navigation or command search; accessible label, initial focus, Escape/close and focus restoration, route changes and desktop resize close mobile overlay. Keyboard shortcut remains Ctrl/Cmd+K. Preserve skip link.
- AC-03: Search is explicit, bounded to 256 characters, debounced 220ms, aborted on close/change and fenced by revision. Short input, loading, empty, error and retry are distinct. Cap returned hits at 60 and reject malformed or unsafe routes; render only known resource metadata, no stale results. No new storage or automatic write retry.
- AC-04: Existing installed browser smoke verifies mobile navigation and command-search open/close/focus and real synthetic result navigation; desktop/mobile geometry and screenshots on review checkpoint. No actual visual acceptance without execution.

## Non-goals
No new API, schema, dependency, token persistence, auth policy, or product-wide redesign. No instant revocation guarantee; server is authoritative. Full shell/operational milestone remains open until later slices and browser evidence.
