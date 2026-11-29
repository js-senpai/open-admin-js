import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { readProjects, coverageKind, summarizeCoverage, coverageStatus } from "./baseline-lib.mjs";
const out=resolve(process.argv[2]||"baseline-artifacts");
mkdirSync(out,{recursive:true});
const rows=[];
const write=()=>writeFileSync(join(out,"coverage-index.json"),JSON.stringify({head:process.env.GITHUB_SHA??null,provider:"vitest-v8",scope:"project-owned source; cross-package integration coverage not aggregated",projects:rows},null,2)+"\n");
for(const {path,manifest} of readProjects(process.cwd())) {
  const additional=new Set(["packages/nest","packages/payments","packages/admin-client"]).has(path);
  const kind=additional?"vitest":coverageKind(manifest);
  if(kind!=="vitest") { rows.push({path,name:manifest.name,status:kind==="other"?"not-measured-other-runner":"not-measured-no-test"});write();continue; }
  const reports=join(out,path.replace("/","--"));
  const start=Date.now();
  const include=["src/**/*.{ts,tsx,js,mjs}","app/**/*.{ts,tsx,js,mjs}","components/**/*.{ts,tsx,js,mjs}","lib/**/*.{ts,tsx,js,mjs}","middleware.ts"];
  const args=[...(additional?["--dir",path,"exec","vitest","run","--config","../../scripts/ai/runtime-contracts.config.mjs"]:["--filter",manifest.name,"run","test"]),"--coverage.enabled","--coverage.provider=v8","--coverage.all",...include.map(p=>"--coverage.include="+p),"--coverage.exclude=**/*.{test,spec,stories}.{ts,tsx,js,mjs}","--coverage.exclude=**/*.d.ts","--coverage.exclude=**/test-setup.ts","--coverage.reporter=json-summary","--coverage.reporter=json","--coverage.reporter=text-summary","--coverage.reportsDirectory="+reports];
  const result=spawnSync("pnpm",args,{stdio:"inherit",timeout:8*60*1000});
  let report=null;
  try {report=JSON.parse(readFileSync(join(reports,"coverage-summary.json"),"utf8"));}catch{}
  const status=coverageStatus(manifest.name,result.status,report);
  rows.push({path,name:manifest.name,status,exitCode:result.status,signal:result.signal??null,durationMs:Date.now()-start,metrics:status==="measured"?summarizeCoverage(report):null});
  write();
}
console.table(rows.map(r=>({package:r.name,status:r.status,lines:r.metrics?.lines.pct??"-",branches:r.metrics?.branches.pct??"-",durationMs:r.durationMs??"-"})));
if(rows.some(r=>["test-failed","report-missing"].includes(r.status)))process.exitCode=1;
