# Agent engineering guide

Read AGENTS.md first. Select roles from roles/ and a workflow from workflows/. A role file is portable guidance, not proof of a native subagent. One executor can act sequentially and must perform a fresh review pass. Native Claude/Gemini/Cursor/Copilot hooks are not assumed installed; the canonical Git checks are tool-independent.

Handoff: record spec ID, branch, base SHA, current role, acceptance IDs, actual commands/results or NOT RUN, unresolved findings and next role. Never include secrets.

## Specs and checks
Copy specs/_template into specs/<id>-<slug>. Give every criterion a stable AC-NN ID and repository-relative test/evidence paths in acceptance.json. The checker validates file existence and structure, not semantic completeness or test execution. For behavior changes, update a relevant spec and acceptance manifest; for documentation or dependency-only changes describe the exemption in the PR. CI validates changed-path traceability mechanically; human review verifies relevance.

Run:
- node --test scripts/ai/policy.test.mjs
- node scripts/ai/check-policy.mjs
- node scripts/ai/check-spec.mjs
- node scripts/ai/check-changed.mjs <base SHA>
- node scripts/ai/check-staged.mjs
- node scripts/ai/check-push.mjs

## Opt-in Git hooks
First inspect git config --show-origin --get core.hooksPath and record the existing value (if any). Do not replace custom hooks without consent. From the repository root, run git config --local core.hooksPath .githooks only if you agree. The shims need Git's shell and Node on PATH. Pre-commit checks added staged lines for whitespace/conflict markers and a limited set of high-confidence secret patterns, without printing matched content or restaging files. It is not a complete secret scanner or formatter. Pre-push runs policy checks and workspace lint/typecheck/test with bounded timeouts; install the pinned pnpm and dependencies first. No network install or publish is performed by the hooks.

To uninstall, restore your recorded local value (git config --local core.hooksPath <previous-value>) or remove only the local setting with git config --local --unset core.hooksPath if none existed. Emergency --no-verify does not bypass CI. CI is authoritative and runs even without hooks. Full integration, build and release validation remain in the existing CI workflows. Local checks can be bypassed and are not a security boundary. The real Git hook smoke suite runs on Linux and Windows in CI using temporary local repositories and actual pnpm fixture commands. Local pre-push runs full workspace lint/typecheck/test rather than a package subset. It refuses a dirty worktree or any pushed non-deletion ref whose peeled commit differs from HEAD; check out the intended commit and push it separately. Deletion-only pushes skip local workspace checks. Ignored files and concurrent changes are not a security boundary; CI validates the actual commit. Run the hook smoke tests with node --test scripts/ai/hooks.test.mjs after installing pinned pnpm.
