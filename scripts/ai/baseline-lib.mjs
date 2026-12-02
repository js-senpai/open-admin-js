import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export const runtimeNames = ["resource","core","auth","permissions","plugin-sdk","storage","queue","notifications","mail","payments","nest","admin-client","prisma"];
export function readProjects(root) {
  return ["apps","packages","examples"].flatMap(group => readdirSync(join(root,group),{withFileTypes:true}).filter(d=>d.isDirectory()&&existsSync(join(root,group,d.name,"package.json"))).map(d=>{
    const path=group+"/"+d.name;
    return {path,manifest:JSON.parse(readFileSync(join(root,path,"package.json"),"utf8"))};
  })).sort((a,b)=>a.path.localeCompare(b.path));
}
export function classifyRegistry(metadata, version, expected) {
  const distTags=metadata?.["dist-tags"] ?? {};
  const entry=metadata?.versions?.[version];
  const integrity=entry?.dist?.integrity ?? null;
  const status=!metadata?"unavailable":!entry?"not-public":!integrity||!expected?"public-unverified":integrity===expected?"match":"mismatch";
  return {status,distTags,integrity,expectedIntegrity:expected??null};
}
export function graphOrder(graph) {
  const done=new Set(), active=new Set(), result=[];
  function visit(name) {
    if (!Object.hasOwn(graph,name)) throw Error("Unknown internal dependency: "+name);
    if (active.has(name)) throw Error("Dependency cycle: "+name);
    if (done.has(name)) return;
    active.add(name);
    for (const dep of [...graph[name]].sort()) visit(dep);
    active.delete(name); done.add(name); result.push(name);
  }
  for(const name of Object.keys(graph).sort()) visit(name);
  return result;
}
export function coverageKind(manifest) {
  const script=manifest.scripts?.test;
  return !script?"no-test":/\bvitest\s+run\b/.test(script)?"vitest":"other";
}
export function summarizeCoverage(report) {
  const total=report?.total;
  if (!total || !(total.lines?.total>0)) return null;
  const metrics={};
  for(const key of ["lines","branches","functions","statements"]) {
    const m=total[key];
    if (!m||!Number.isInteger(m.total)||!Number.isInteger(m.covered)||m.total<0||m.covered<0||m.covered>m.total||typeof m.pct!=="number"||!Number.isFinite(m.pct)||m.pct<0||m.pct>100) return null;
    metrics[key]={total:m.total,covered:m.covered,pct:m.total===0?null:m.pct};
  }
  return metrics;
}

const typeOnlyPackages = new Set(["@openadminjs/notifications","@openadminjs/queue","@openadminjs/plugin-sdk"]);
export function coverageStatus(name, exitCode, report) {
  if(exitCode!==0)return "test-failed";
  if(summarizeCoverage(report))return "measured";
  if(typeOnlyPackages.has(name)&&["lines","statements"].every(k=>report?.total?.[k]?.total===0&&report.total[k].covered===0)&&["branches","functions"].every(k=>Number.isInteger(report?.total?.[k]?.total)&&report.total[k].total>=0&&report.total[k].covered===report.total[k].total))return "not-applicable-type-only";
  return "report-missing";
}

// Original tested archives from run 45856669005, not the evolving source version.
export const historicalCandidate = Object.freeze({openadminjs:"0.3.0-rc.1",...Object.fromEntries(runtimeNames.map(n=>["@openadminjs/"+n,"0.2.0-rc.1"]))});
