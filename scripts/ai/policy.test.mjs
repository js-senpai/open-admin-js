import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { validateSpecs } from "./check-spec.mjs";
import { validatePolicy } from "./check-policy.mjs";
import { requiresSpec, hasSpecChange } from "./check-changed.mjs";
import { scanAddedLines } from "./check-staged.mjs";

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "oa-policy-"));
  t.after(() => rmSync(root,{recursive:true,force:true}));
  function put(path, body) { const file = join(root,path); mkdirSync(dirname(file),{recursive:true}); writeFileSync(file,body); }
  const prefix = "specs/OA-1-test/";
  put(prefix+"spec.md","AC-01: Example");
  put(prefix+"plan.md","Plan");
  put(prefix+"tasks.md","Tasks");
  put("tests/a file.test.mjs","// test");
  const manifest = {id:"OA-1",criteria:[{id:"AC-01",tests:["tests/a file.test.mjs"]}]};
  const save = () => put(prefix+"acceptance.json",JSON.stringify(manifest));
  save();
  return {root,put,manifest,save};
}
test("valid spec supports paths containing spaces",t=>{const f=fixture(t);assert.deepEqual(validateSpecs(f.root),[]);});
test("reject missing, traversal and absolute evidence",t=>{const f=fixture(t);for(const path of ["missing","../outside","/etc/passwd"]){f.manifest.criteria[0].tests=[path];f.save();assert.ok(validateSpecs(f.root).length);}});
test("reject duplicate, undeclared and unmapped acceptance IDs",t=>{const f=fixture(t);f.manifest.criteria.push({...f.manifest.criteria[0]});f.save();assert.ok(validateSpecs(f.root).length);f.manifest.criteria=[{id:"AC-02",tests:["tests/a file.test.mjs"]}];f.save();assert.ok(validateSpecs(f.root).length);});
test("reject malformed manifest",t=>{const f=fixture(t);f.put("specs/OA-1-test/acceptance.json","{");assert.ok(validateSpecs(f.root).length);});
test("policy reports missing canonical files",t=>{const f=fixture(t);assert.ok(validatePolicy(f.root).some(x=>x.includes("AGENTS.md")));});
test("behavior path classification and same-spec traceability",()=>{assert.equal(requiresSpec(["apps/api/src/a.ts"]),true);assert.equal(requiresSpec(["README.md","packages/cli/package.json"]),false);assert.equal(hasSpecChange(["specs/OA-1/spec.md","specs/OA-2/acceptance.json"]),false);assert.equal(hasSpecChange(["specs/OA-1/spec.md","specs/OA-1/acceptance.json"]),true);});
test("staged scanner flags additions without returning credential contents",()=>{const secret="gh"+"p_"+"A".repeat(36);assert.deepEqual(scanAddedLines("@@ -1 +1 @@\n-"+secret+"\n+ordinary"),[]);assert.deepEqual(scanAddedLines("@@ -0,0 +1 @@\n+"+secret),["potential credential"]);assert.deepEqual(scanAddedLines("@@ -0,0 +1 @@\n+<<<<<<< HEAD"),["merge conflict marker"]);});

test("deleted spec files do not satisfy changed-path policy",()=>{const paths=["specs/OA-1/spec.md","specs/OA-1/acceptance.json"];assert.equal(hasSpecChange(paths,p=>!p.endsWith("spec.md")),false);assert.equal(hasSpecChange(paths,()=>true),true);});
test("workflow and hook changes require a spec",()=>{assert.equal(requiresSpec([".github/workflows/ci.yml"]),true);assert.equal(requiresSpec([".githooks/pre-push"]),true);});

test("empty spec directory is rejected",t=>{const f=fixture(t);rmSync(join(f.root,"specs/OA-1-test"),{recursive:true});assert.ok(validateSpecs(f.root).includes("No concrete specifications found"));});
