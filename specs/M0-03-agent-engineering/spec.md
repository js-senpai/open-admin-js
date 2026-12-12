# M0-03 — Portable agent engineering foundation

Status: proposed for review
Base: 65f93f7187af2cd1ad1724dc570f269644ca5f9c

Problem: Cursor-specific rules exist, but maintainers and other coding agents lack a shared contract, role handoffs and executable traceability checks.

## Acceptance
- AC-01: Root and scoped instructions, adapters, eight role definitions and workflow map exist; existing Cursor conventions are preserved.
- AC-02: Specs have stable acceptance IDs and test links; malformed or missing evidence references fail the policy check.
- AC-03: Local hooks are opt-in, inspect staged changes without logging secret values or modifying the index, and offer a bounded pre-push verification.
- AC-04: CI executes policy tests and checks independently of local hooks, without publication or deployment privileges.
- AC-05: Documentation explains activation, exemptions, limitations, handoff and honest evidence reporting.

## Non-goals
No runtime behavior, dependency, migration, release, branding or branch protection changes. Do not claim full AI tool integration or enforce semantic test correctness mechanically. Native agent hooks and consumer scaffold rules are follow-up work.

## Verification
Node built-in tests in scripts/ai/policy.test.mjs; policy checker, CI and opt-in Git hook smoke tests. Acceptance remains pending until actual results and review are recorded.

## Hook smoke refinement
AC-03 must be exercised using real git commit/push against temporary local repositories (including paths with spaces) on Linux and Windows. A pre-push that checks the working tree must refuse non-deletion refs whose peeled commit is not HEAD, or a dirty tracked/untracked worktree; never silently claim a different ref was checked. Deletion-only pushes do not execute workspace tests; remote policy still applies. Reject credentials in added lines even when content resembles a diff header, and do not print the value. Tests use real pnpm with tiny fixture commands, not the full workspace in each push. CI remains authoritative.
