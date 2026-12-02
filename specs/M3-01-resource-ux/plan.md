# Plan

1. Extract pure form payload validation and characterize malformed values, omitted fields and unchanged JSON.
2. Wire form errors, focus and single-flight submission; keep server validation authoritative.
3. Fence create/edit read state by route identity. Add component and API tests.
4. Verify scoped tests and installed browser flows; then table and relation follow-ups.

5. Fix previous CI's erased field type; implement bounded relation reads, stale-result fencing and accessible popover controls.

6. Explicit inline save with synchronous shared mutation guard, field validation, focus restoration and no blur write. Scope list reads by resource/query/revision, debounce bounded search and expose read failure/retry.

7. Typed filter controls using server bracket query grammar, bounded AND filters, page sizes and offset-safe navigation. Reset page atomically on filters/size and recover strictly lower pages after concurrent removal.

8. Constrain selection and bulk results to the current snapshot, report partial/unknown outcomes, refresh without replay, and share strict canonical page reorder validation between drag and native movement controls.

9. Project declared capabilities against existing shell effective grants; fail closed for writes, fence detail route, add native keyboard sort and mobile wrapping, and protect quick edit and destructive actions.

10. Extend the existing installed Playwright journey inside its existing browser context, use disposable fixture records and a separate viewer context, collect populated desktop/mobile screenshot artifacts, assert behavior and clean up fixtures. Keep the economical draft workflow unchanged.
