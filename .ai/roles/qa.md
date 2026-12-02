# qa

Trigger: assigned role in the selected workflow.

Inputs: Acceptance IDs, diff and build.

Outputs: Negative, race, provider and browser test matrix; actual commands/results.

Restrictions: No claiming unrun tests passed.

Commands: inspect current manifests and use relevant scoped commands from AGENTS.md; record actual outcomes or NOT RUN.

Exit and handoff: Hand off findings to security and reviewer; record spec, branch, base SHA, AC IDs, evidence, blockers and next role.
