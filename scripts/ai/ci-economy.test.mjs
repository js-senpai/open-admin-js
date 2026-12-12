import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = name => readFileSync(new URL("../../.github/workflows/" + name + ".yml", import.meta.url), "utf8");
const full = "    if: ${{ github.event_name != 'pull_request' || !github.event.pull_request.draft }}";
function job(source, id) {
  const start = source.indexOf("\n  " + id + ":\n");
  assert.ok(start >= 0, id);
  const tail = source.slice(start + 1);
  return tail.split(/\n(?=  [a-z][\w-]+:\s*$)/m)[0];
}
test("draft-only economy preserves full non-draft, main and reusable CI", () => {
  const ci = read("ci");
  for (const id of ["cli", "database-matrix", "pack", "runtime-packages", "legacy-migrations", "runtime-scaffold"]) assert.ok(job(ci, id).includes(full), id);
  assert.ok(!job(ci, "checks").includes(full));
  assert.match(ci, /workflow_call:\s+inputs:\s+release_security_gate:\s+type: boolean\s+default: true/);
  assert.ok(ci.includes("github.event_name == 'workflow_dispatch' || inputs.release_security_gate"));
  assert.match(ci, /push:\s+branches: \[main\]/);
  assert.match(ci, /workflow_dispatch:/);
});
test("all four workflows refresh on ready and cancel obsolete PR runs only", () => {
  for (const name of ["ci", "quality-gates", "engineering-baseline", "runtime-codeql-diagnostics"]) {
    const source = read(name);
    assert.match(source, /types: \[opened, synchronize, reopened, ready_for_review, converted_to_draft\]/);
    assert.ok(source.includes("github.event.pull_request.number || github.run_id"));
    assert.ok(source.includes("cancel-in-progress: ${{ github.event_name == 'pull_request' }}"));
  }
});
test("defer duplicate coverage and CodeQL, not Linux policy", () => {
  const baseline = read("engineering-baseline");
  const onDemand = "    if: ${{ github.event_name == 'workflow_dispatch' || (github.event_name == 'pull_request' && !github.event.pull_request.draft) }}";
  for (const id of ["registry", "coverage"]) assert.ok(job(baseline, id).includes(onDemand), id);
  assert.match(baseline, /push:\s+branches: \[feat\/m0-agent-engineering\]\s+paths:/);
  assert.ok(job(baseline, "dependency-triage").includes("if: ${{ github.event_name == 'push' }}"));
  assert.ok(job(baseline, "dependency-triage").includes("for scope in prod dev"));
  assert.ok(job(baseline, "dependency-triage").includes('exit "$result"'));
  assert.ok(!job(baseline, "dependency-triage").includes("id-token: write"));
  assert.ok(job(read("runtime-codeql-diagnostics"), "diagnose").includes(full));
  const quality = read("quality-gates");
  assert.ok(quality.includes("github.event.pull_request.draft && '[\"ubuntu-24.04\"]' || '[\"ubuntu-24.04\",\"windows-latest\"]'"));
  assert.ok(job(quality, "agent-policy").includes("node scripts/ai/check-policy.mjs"));
  assert.ok(job(quality, "agent-policy").includes("node scripts/ai/secret-history.mjs"));
});
