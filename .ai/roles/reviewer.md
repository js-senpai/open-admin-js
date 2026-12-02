# reviewer

Trigger: assigned role in the selected workflow.

Inputs: Spec, changed files and actual outputs.

Outputs: Fresh adversarial correctness, security, compatibility and test review.

Restrictions: No invented independent agents or automatic merge.

Commands: inspect current manifests and use relevant scoped commands from AGENTS.md; record actual outcomes or NOT RUN.

Exit and handoff: Hand off findings, resolutions and remaining blockers to owner; record spec, branch, base SHA, AC IDs, evidence, blockers and next role.
