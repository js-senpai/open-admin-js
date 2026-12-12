import test from "node:test";
import assert from "node:assert/strict";
import { recoveryPlan, verifyConsumerLock } from "./recovery-lib.mjs";
import { runtimeNames, historicalCandidate } from "./baseline-lib.mjs";
import { validateScaffoldContract } from "./scaffold-contract.mjs";

function fixture(missing=["resource","core","auth"]) {
  const names=runtimeNames.map(n=>"@openadminjs/"+n);
  const manifest=Object.fromEntries(names.map(name=>[name,{version:"0.2.0-rc.1",dependencies:{}}]));
  manifest["@openadminjs/core"].dependencies={"@openadminjs/resource":"0.2.0-rc.1"};
  manifest["@openadminjs/nest"].dependencies={"@openadminjs/core":"0.2.0-rc.1"};
  const report={referenceRun:45856669005,packages:["openadminjs",...names].map((name,i)=>{
    const version=i?"0.2.0-rc.1":"0.3.0-rc.1";
    const absent=missing.includes(name.replace("@openadminjs/",""));
    const expectedIntegrity="sha512-"+Buffer.alloc(64,i).toString("base64");
    return {name,version,reference:"verified",status:absent?"not-public":"match",expectedIntegrity,integrity:absent?null:expectedIntegrity,distTags:{latest:i?"0.0.0-stage":"0.2.0",...(absent?{}:{next:version})}};
  })};
  return {report,manifest};
}
test("partial release plans only missing versions dependency-first",()=>{
  const f=fixture();const p=recoveryPlan(f.report,f.manifest);
  assert.equal(p.status,"blocked-missing");
  assert.deepEqual(p.publishOrder,["@openadminjs/auth","@openadminjs/resource","@openadminjs/core"]);
  assert.equal(p.registryInstallReady,false);
});
test("all exact versions and next tags match",()=>{const f=fixture([]);const p=recoveryPlan(f.report,f.manifest);assert.equal(p.status,"ready-for-smoke");assert.equal(p.registryInstallReady,true);assert.deepEqual(p.publishOrder,[]);});
test("tag drift is a separate operator action, not a republish",()=>{const f=fixture([]);f.report.packages[0].distTags.next="0.2.0";const p=recoveryPlan(f.report,f.manifest);assert.equal(p.status,"blocked-tags");assert.deepEqual(p.tagReview,["openadminjs"]);assert.deepEqual(p.publishOrder,[]);});
test("invalid evidence fails closed",()=>{
  for(const mutate of [
    f=>{f.report.referenceRun=1;},
    f=>{f.report.packages.pop();},
    f=>{f.report.packages[1]=f.report.packages[0];},
    f=>{f.report.packages[0].reference="reference-missing";},
    f=>{f.report.packages[0].integrity="sha512-other";},
    f=>{f.report.packages[0].status="unavailable";},
    f=>{f.report.packages[0].distTags.latest="0.3.0-rc.1";},
    f=>{delete f.manifest["@openadminjs/core"];},
    f=>{f.manifest["@openadminjs/core"].dependencies={"@openadminjs/resource":"0.1.0"};},
    f=>{f.manifest["@openadminjs/resource"].dependencies={"@openadminjs/core":"0.2.0-rc.1"};}
  ]) {const f=fixture();mutate(f);assert.throws(()=>recoveryPlan(f.report,f.manifest));}
  const unexpected=fixture(["storage"]);assert.throws(()=>recoveryPlan(unexpected.report,unexpected.manifest));
});
test("consumer lock requires exact versions, integrity and registry URLs",()=>{
  const f=fixture([]);const p=recoveryPlan(f.report,f.manifest);
  const lock={packages:Object.fromEntries(p.packages.map(r=>["node_modules/"+r.name,{version:r.version,integrity:r.expectedIntegrity,resolved:"https://registry.npmjs.org/"+r.name+"/-/package.tgz"}]))};
  assert.doesNotThrow(()=>verifyConsumerLock(lock,p.packages));
  lock.packages["node_modules/openadminjs"].resolved="file:local.tgz";
  assert.throws(()=>verifyConsumerLock(lock,p.packages));
});

test("registry consumer rejects nested mismatched candidate copies",()=>{
  const f=fixture([]);const p=recoveryPlan(f.report,f.manifest);
  const lock={packages:Object.fromEntries(p.packages.map(r=>["node_modules/"+r.name,{version:r.version,integrity:r.expectedIntegrity,resolved:"https://registry.npmjs.org/"+r.name+"/-/package.tgz"}]))};
  lock.packages["node_modules/@openadminjs/nest/node_modules/@openadminjs/core"]={...lock.packages["node_modules/@openadminjs/core"],version:"0.0.0-stage"};
  assert.throws(()=>verifyConsumerLock(lock,p.packages),/mismatch/i);
});
test("registry scaffold contract detects local references, aliases and copied sources",()=>{
  const versions={"@openadminjs/core":"0.2.0-rc.1","@openadminjs/resource":"0.2.0-rc.1"};
  const fixture=()=>({manifests:[{path:"package.json",data:{dependencies:{...versions}}},{path:"apps/api/package.json",data:{dependencies:{"@openadminjs/core":"0.2.0-rc.1"}}}],paths:{"@app/*":["src/*"]},localPaths:[]});
  assert.doesNotThrow(()=>validateScaffoldContract(fixture(),versions));
  for(const mutate of [
    x=>{x.manifests[1].data.dependencies["@openadminjs/core"]="workspace:*";},
    x=>{delete x.manifests[0].data.dependencies["@openadminjs/core"];},
    x=>{x.manifests[0].data.pnpm={overrides:{"@openadminjs/core":"file:archive.tgz"}};},
    x=>{x.manifests[0].data.overrides={"@openadminjs/core":{"@openadminjs/resource":"file:archive.tgz"}};},
    x=>{x.paths["@openadminjs/core"]=["packages/core/src/index.ts"];},
    x=>{x.paths["@openadminjs/*"]=["packages/*/src/index.ts"];},
    x=>{x.localPaths=["packages/core"];}
  ]){const x=fixture();mutate(x);assert.throws(()=>validateScaffoldContract(x,versions));}
});

test("historical recovery is independent of evolving source versions",()=>{
  const f=fixture();f.report.sourceVersions={openadminjs:"0.3.0-rc.2","@openadminjs/nest":"0.2.0-rc.2"};
  assert.equal(historicalCandidate.openadminjs,"0.3.0-rc.1");
  assert.equal(recoveryPlan(f.report,f.manifest).packages.find(p=>p.name==="@openadminjs/nest").version,"0.2.0-rc.1");
});
