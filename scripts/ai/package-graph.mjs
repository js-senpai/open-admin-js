import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { readProjects, graphOrder, runtimeNames } from "./baseline-lib.mjs";
const projects=readProjects(process.cwd());
const names=new Set(projects.map(p=>p.manifest.name));
if(names.size!==projects.length) throw Error("Duplicate workspace package name");
const rows=projects.map(({path,manifest:p})=>({
  path,name:p.name,version:p.version,private:p.private===true,
  runtime:runtimeNames.some(n=>p.name==="@openadminjs/"+n),
  internal:Object.fromEntries(Object.entries({...p.dependencies,...p.optionalDependencies,...p.peerDependencies}).filter(([name])=>name.startsWith("@openadminjs/"))),
  workspaceEntry:p.exports??p.main??null,
  publishedEntry:runtimeNames.some(n=>p.name==="@openadminjs/"+n)?".":p.name==="openadminjs"?[".","./create-project"]:null,
  engines:p.engines??null,hasTest:Boolean(p.scripts?.test)
}));
const graph=Object.fromEntries(rows.map(p=>[p.name,Object.keys(p.internal)]));
const order=graphOrder(graph);
const output=resolve(process.argv[2]||"baseline-artifacts");
mkdirSync(output,{recursive:true});
writeFileSync(join(output,"package-graph.json"),JSON.stringify({head:process.env.GITHUB_SHA??null,order,packages:rows},null,2)+"\n");
console.log("Dependency-first order:",order.join(" → "));
