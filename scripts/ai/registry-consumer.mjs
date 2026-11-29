import { readFileSync,writeFileSync,mkdtempSync,rmSync } from "node:fs";
import { join,resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { recoveryPlan,verifyConsumerLock } from "./recovery-lib.mjs";
const out=resolve(process.argv[2]||"baseline-artifacts");
const original=resolve(process.argv[3]||"reference-runtime");
const reportPath=join(out,"recovery.json");
let result={status:"preflight-failed",registrySmoke:"not-run"};
const save=()=>writeFileSync(reportPath,JSON.stringify(result,null,2)+"\n");
let cwd;
function run(command,args) {
  const r=spawnSync(command,args,{cwd,stdio:"inherit",timeout:5*60*1000,env:{...process.env,NPM_CONFIG_REGISTRY:"https://registry.npmjs.org",NPM_CONFIG_IGNORE_SCRIPTS:"true"}});
  if(r.error||r.status!==0)throw Error("Registry consumer step failed: "+command);
}
try {
  const plan=recoveryPlan(JSON.parse(readFileSync(join(out,"registry.json"),"utf8")),JSON.parse(readFileSync(join(original,"runtime-manifest.json"),"utf8")));
  result={...plan,registrySmoke:"blocked"};
  save();
  console.log("Recovery preflight:",plan.status,"Missing order:",plan.publishOrder.join(",")||"none","Tag review:",plan.tagReview.join(",")||"none");
  if(plan.registryInstallReady) {
    result.registrySmoke="failed";save();
    cwd=mkdtempSync(join(tmpdir(),"oa-registry-smoke-"));
    writeFileSync(join(cwd,"package.json"),JSON.stringify({private:true,type:"module",dependencies:Object.fromEntries(plan.packages.map(r=>[r.name,r.version]))}));
    run("npm",["install","--registry=https://registry.npmjs.org","--ignore-scripts","--no-audit","--no-fund","--cache",join(cwd,"npm-cache")]);
    verifyConsumerLock(JSON.parse(readFileSync(join(cwd,"package-lock.json"),"utf8")),plan.packages);
    writeFileSync(join(cwd,"smoke.mjs"),readFileSync(new URL("../runtime-consumer.mjs",import.meta.url)));
    run(process.execPath,["smoke.mjs"]);
    run(process.execPath,["node_modules/openadminjs/dist/index.js","--help"]);
    result.registrySmoke="passed";save();
  }
} catch(e) {
  result.error=e.message;save();console.error(e.message);process.exitCode=1;
} finally {if(cwd)rmSync(cwd,{recursive:true,force:true});}
