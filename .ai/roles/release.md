# release

Trigger: assigned role in the selected workflow.

Inputs: Approved spec, passing gates and manifest.

Outputs: DAG, integrity, channel verification and rollback plan.

Restrictions: No publish, promote or approval without owner authorization.

Commands: inspect current manifests and use relevant scoped commands from AGENTS.md; record actual outcomes or NOT RUN.

Exit and handoff: Hand off actual registry/CI evidence to owner; record spec, branch, base SHA, AC IDs, evidence, blockers and next role.
