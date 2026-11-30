# M3-01 — Resource form and table UX

## Scope: first vertical slice (form safety)
Preserve Open Core styling, existing resource metadata, BFF and server authorization. The existing form submits blank values as null, accepts malformed JSON as text, loses structured backend validation issues, and can render edit before data arrives. UI permission declarations are not grants; server checks remain authoritative. No schema, package dependency, public SDK or deployment change.

- AC-01: Serialize only editable fields. Create omits untouched optional blanks; reject malformed finite numbers, decimal, boolean, enum and JSON values before I/O. Preserve false, zero and decimal strings. Edit only changed fields (including unchanged projected JSON omission), refuse missing initial record. Unsupported scalar clearing must fail visibly rather than coerce to zero/null. Explicit JSON null remains valid.
- AC-02: Submit is single-flight; validation errors identify and focus the first field, are associated with its control, and do not erase input. Preserve bounded backend field errors only for structured 422 validation responses; unknown fields remain hidden. No automatic mutation retry introduced.
- AC-03: Create/edit route loading and failure must not mount a form for an outdated route or an unloaded record. Ignore stale responses and abort superseded reads. Preserve existing upload and token creation contract. Require browser regression before full M3-01 acceptance.

Follow-up: relation picker race and keyboard, table list stale data, inline edit/reorder/bulk, filter/pagination, permission-aware action visibility, responsive/browser/localization acceptance. No complete M3-01 or release approval.

AC-04: Relation picker limits every list request to 20 records, bounds search to 256 characters, debounces nonempty search, cancels superseded reads and renders only matching request results and selected labels. Distinguish loading/error/empty, retry reads explicitly, use separate native clear button, accessible search, keyboard Escape and focus restoration. No automatic mutation retry; server permission checks unchanged.
