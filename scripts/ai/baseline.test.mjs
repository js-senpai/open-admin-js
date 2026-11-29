import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { classifyRegistry, graphOrder, coverageKind, summarizeCoverage, readProjects, coverageStatus } from "./baseline-lib.mjs";

test("registry distinguishes unavailable, missing, unverified and integrity mismatch", () => {
  assert.equal(classifyRegistry(null, "1.0.0", "sha512-x").status, "unavailable");
  assert.equal(classifyRegistry({versions:{}}, "1.0.0", "sha512-x").status, "not-public");
  const metadata = {"dist-tags": {next:"1.0.0"}, versions: {"1.0.0": {dist:{integrity:"sha512-x"}}}};
  assert.equal(classifyRegistry(metadata,"1.0.0",null).status,"public-unverified");
  assert.equal(classifyRegistry(metadata,"1.0.0","sha512-x").status,"match");
  assert.equal(classifyRegistry(metadata,"1.0.0","sha512-y").status,"mismatch");
  assert.equal(classifyRegistry({versions:{"1.0.0":{}}},"1.0.0","sha512-x").status,"public-unverified");
});
test("dependency order is deterministic and dependency-first", () => {
  assert.deepEqual(graphOrder({z:["a"],a:[],b:[]}),["a","b","z"]);
  assert.throws(()=>graphOrder({a:["b"],b:["a"]}),/cycle/i);
  assert.throws(()=>graphOrder({a:["missing"]}),/unknown/i);
});
test("coverage distinguishes Vitest, node:test and absent test scripts", () => {
  assert.equal(coverageKind({scripts:{test:"pnpm run sync-template && vitest run"}}),"vitest");
  assert.equal(coverageKind({scripts:{test:"node --test test/*.test.mjs"}}),"other");
  assert.equal(coverageKind({}),"no-test");
});
test("coverage summary rejects absent, malformed and empty metrics", () => {
  const total = Object.fromEntries(["lines","branches","functions","statements"].map(k=>[k,{total:10,covered:7,pct:70}]));
  assert.equal(summarizeCoverage({total}).lines.pct,70);
  assert.equal(summarizeCoverage(null),null);
  assert.equal(summarizeCoverage({total:{...total,lines:{total:0,covered:0,pct:100}}}),null);
  assert.equal(summarizeCoverage({total:{...total,lines:{total:10,covered:11,pct:110}}}),null);
});

test("workspace discovery ignores directories without manifests", t => {
  const root=mkdtempSync(join(tmpdir(),"oa-baseline-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  for(const path of ["apps","packages/legacy","packages/live","examples"])mkdirSync(join(root,path),{recursive:true});
  writeFileSync(join(root,"packages/live/package.json"),JSON.stringify({name:"live"}));
  assert.deepEqual(readProjects(root).map(p=>p.path),["packages/live"]);
  writeFileSync(join(root,"packages/legacy/package.json"),"{");
  assert.throws(()=>readProjects(root),SyntaxError);
});

test("empty coverage only qualifies for known type-only contracts, never a failure",()=>{
  const empty={total:Object.fromEntries(["lines","branches","functions","statements"].map(k=>[k,{total:0,covered:0,pct:100}]))};
  assert.equal(coverageStatus("@openadminjs/queue",0,empty),"not-applicable-type-only");
  assert.equal(coverageStatus("@openadminjs/queue",1,empty),"test-failed");
  assert.equal(coverageStatus("@openadminjs/queue",0,null),"report-missing");
  assert.equal(coverageStatus("@openadminjs/mail",0,empty),"report-missing");
  const covered={total:Object.fromEntries(["lines","branches","functions","statements"].map(k=>[k,{total:10,covered:5,pct:50}]))};
  assert.equal(coverageStatus("@openadminjs/queue",0,covered),"measured");
});

test("V8 synthetic fully covered branches/functions do not make type-only files executable",()=>{
  const empty={total:{lines:{total:0,covered:0,pct:100},statements:{total:0,covered:0,pct:100},branches:{total:2,covered:2,pct:100},functions:{total:2,covered:2,pct:100}}};
  assert.equal(coverageStatus("@openadminjs/plugin-sdk",0,empty),"not-applicable-type-only");
  assert.equal(coverageStatus("@openadminjs/admin-client",0,empty),"report-missing");
  assert.equal(coverageStatus("@openadminjs/plugin-sdk",0,{total:{...empty.total,branches:{total:2,covered:1,pct:50}}}),"report-missing");
  assert.equal(coverageStatus("@openadminjs/plugin-sdk",0,{total:{lines:empty.total.lines,statements:empty.total.statements}}),"report-missing");
});
