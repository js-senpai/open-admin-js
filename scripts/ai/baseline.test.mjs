import test from "node:test";
import assert from "node:assert/strict";
import { classifyRegistry, graphOrder, coverageKind, summarizeCoverage } from "./baseline-lib.mjs";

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
