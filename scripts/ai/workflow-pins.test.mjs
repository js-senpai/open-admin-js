import test from "node:test";
import assert from "node:assert/strict";
import { validateWorkflow } from "./check-workflow-pins.mjs";
const sha = "a".repeat(40);
test("accepts pinned external and local workflow references", () => {
  assert.deepEqual(validateWorkflow("fixture.yml", "steps:\n  - uses: actions/checkout@" + sha + " # v4\n    with:\n      persist-credentials: false\n  - uses: './.github/workflows/ci.yml'\n"), []);
});
test("rejects mutable refs, abbreviated hashes and Docker tags", () => {
  for (const ref of ["actions/checkout@v4","actions/setup-node@main","pnpm/action-setup@abcdef","docker://alpine:latest"]) {
    assert.ok(validateWorkflow("fixture.yml", "steps:\n  - uses: " + ref + "\n").length);
  }
});
test("rejects checkout without explicit credential persistence disabled", () => {
  for (const suffix of ["", "\n    with:\n      persist-credentials: true", "\n  - run: echo next\n    with:\n      persist-credentials: false"])
    assert.ok(validateWorkflow("fixture.yml","steps:\n  - uses: actions/checkout@" + sha + suffix + "\n").length);
});
test("rejects ambiguous uses declarations instead of accepting expressions", () => {
  for (const line of ["  - uses: ${{ inputs.action }}","  - uses:","  - uses: actions/checkout@" + sha + " extra"])
    assert.ok(validateWorkflow("fixture.yml",line).length);
});
