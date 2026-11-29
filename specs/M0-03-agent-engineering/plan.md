# Implementation plan

1. Preserve existing Cursor rules and add a canonical portable contract.
2. Define scoped instructions, role handoffs, workflow and spec templates.
3. Add dependency-free policy validator and tests; use structured traceability rather than parsing prose.
4. Add opt-in Git hook shims and documented commands. CI is authoritative; local hooks can be bypassed.
5. Add read-only quality workflow and extend PR template.
6. Review negative cases, Windows Git compatibility and actual CI results.

Rollback: revert this PR; developers restore their previous local core.hooksPath. No runtime/data impact.
