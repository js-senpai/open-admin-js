# Evidence

Spec and real-DB regressions authored at 889cbb5. Local RED/GREEN not run. Implementation uses scoped in-transaction reads and single DB transaction, preserves post-commit file cleanup. Explicit CI PostgreSQL test after migrate; no production connection. External effects, trusted plugins, custom actions and media/API hooks are documented limits. CI pending.
