import { runtimeNames, graphOrder } from "./baseline-lib.mjs";
const runtimeVersion="0.2.0-rc.1", cliVersion="0.3.0-rc.1";
const runtime=runtimeNames.map(n=>"@openadminjs/"+n);
const versions=Object.fromEntries([["openadminjs",cliVersion],...runtime.map(n=>[n,runtimeVersion])]);
const recoverable=new Set(["resource","core","auth"].map(n=>"@openadminjs/"+n));
function integrity(value) {
  return typeof value==="string"&&/^sha512-[A-Za-z0-9+/]{86}==$/.test(value);
}
export function recoveryPlan(report,manifest) {
  if(report?.referenceRun!==45856669005||!Array.isArray(report.packages)||report.packages.length!==Object.keys(versions).length)throw Error("Unexpected registry evidence or source run");
  if(!manifest||Object.keys(manifest).length!==runtime.length||runtime.some(n=>!Object.hasOwn(manifest,n)))throw Error("Incomplete historical manifest");
  const seen=new Set(), missing=new Set(), tagReview=[];
  for(const r of report.packages) {
    if(!r||!Object.hasOwn(versions,r.name)||seen.has(r.name)||r.version!==versions[r.name]||r.reference!=="verified"||!integrity(r.expectedIntegrity))throw Error("Invalid candidate evidence");
    seen.add(r.name);
    if(r.distTags?.latest===r.version)throw Error("Prerelease latest tag is unsafe: "+r.name);
    if(r.status==="match"&&r.integrity===r.expectedIntegrity) {
      if(r.distTags?.next!==r.version)tagReview.push(r.name);
    } else if(r.status==="not-public"&&r.integrity===null&&recoverable.has(r.name))missing.add(r.name);
    else throw Error("Unexpected registry status: "+r.name);
  }
  const graph={};
  for(const name of runtime) {
    const entry=manifest[name];
    if(entry?.version!==runtimeVersion||!entry.dependencies||typeof entry.dependencies!=="object"||Array.isArray(entry.dependencies))throw Error("Invalid historical entry: "+name);
    graph[name]=[];
    for(const [dep,version] of Object.entries(entry.dependencies)) {
      if(!dep.startsWith("@openadminjs/"))continue;
      if(!runtime.includes(dep)||version!==versions[dep])throw Error("Incompatible historical dependency: "+dep);
      graph[name].push(dep);
    }
  }
  const publishOrder=graphOrder(graph).filter(n=>missing.has(n));
  const status=missing.size?"blocked-missing":tagReview.length?"blocked-tags":"ready-for-smoke";
  return {referenceRun:report.referenceRun,sourceCommit:"65f93f7187af2cd1ad1724dc570f269644ca5f9c",status,publishOrder,tagReview:tagReview.sort(),registryInstallReady:status==="ready-for-smoke",packages:report.packages.map(r=>({name:r.name,version:r.version,expectedIntegrity:r.expectedIntegrity})),authorization:"none; read-only preflight"};
}
export function verifyConsumerLock(lock,packages) {
  const check=(r,entry)=>{
    if(!entry||entry.version!==r.version||entry.integrity!==r.expectedIntegrity)throw Error("Consumer lock mismatch: "+r.name);
    let url;
    try{url=new URL(entry.resolved);}catch{throw Error("Invalid consumer resolution: "+r.name);}
    if(url.origin!=="https://registry.npmjs.org"||url.username||url.password)throw Error("Non-registry resolution: "+r.name);
  }
  for(const r of packages)check(r,lock?.packages?.["node_modules/"+r.name]);
  for(const [path,entry] of Object.entries(lock.packages)) {
    for(const r of packages)if(path.endsWith("/node_modules/"+r.name))check(r,entry);
    if(path&&entry.link)throw Error("Local linked dependency: "+path);
    if(path&&entry.resolved&&/^(file:|link:|workspace:)/.test(entry.resolved))throw Error("Local dependency: "+path);
  }
}
