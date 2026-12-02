import { readFileSync,writeFileSync,mkdtempSync,rmSync,mkdirSync } from "node:fs";
import { join,resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readScaffoldContract,validateScaffoldContract } from "./scaffold-contract.mjs";
import { recoveryPlan,verifyConsumerLock } from "./recovery-lib.mjs";
const out=resolve(process.argv[2]||"baseline-artifacts");
const original=resolve(process.argv[3]||"reference-runtime");
const reportPath=join(out,"recovery.json");
let result={status:"preflight-failed",registrySmoke:"not-run",scaffoldGeneration:"not-run",scaffolds:[]};
const save=()=>writeFileSync(reportPath,JSON.stringify(result,null,2)+"\n");
let cwd;
function run(command,args,options={}) {
  const r=spawnSync(command,args,{cwd:options.cwd??cwd,stdio:options.quiet?["ignore","pipe","pipe"]:"inherit",encoding:"utf8",maxBuffer:1024*1024,timeout:5*60*1000,env:{...process.env,NPM_CONFIG_REGISTRY:"https://registry.npmjs.org",NPM_CONFIG_IGNORE_SCRIPTS:"true",...options.env}});
  if(r.error||r.status!==0) {
    const label=options.label??command;
    // Only generated disposable credentials exist in the quiet scaffold subprocess.
    // Preserve stderr diagnostics; never print the generated password or stdout.
    let diagnostic=options.quiet?String(r.stderr??""):"";
    for(const value of Object.values(options.env??{}))if(value)diagnostic=diagnostic.split(value).join("[redacted]");
    if(diagnostic)console.error(diagnostic.slice(-2000));
    throw Error("Registry consumer step failed: "+label+" (exit "+(r.status??"unknown")+")");
  }
}
try {
  const plan=recoveryPlan(JSON.parse(readFileSync(join(out,"registry.json"),"utf8")),JSON.parse(readFileSync(join(original,"runtime-manifest.json"),"utf8")));
  result={...plan,registrySmoke:"blocked",scaffoldGeneration:"failed",scaffolds:[]};
  save();
  console.log("Recovery preflight:",plan.status,"Missing order:",plan.publishOrder.join(",")||"none","Tag review:",plan.tagReview.join(",")||"none");
  cwd=mkdtempSync(join(tmpdir(),"oa-registry-smoke-"));
  const cli=plan.packages.find(r=>r.name==="openadminjs");
  const versions=Object.fromEntries(plan.packages.filter(r=>r.name!=="openadminjs").map(r=>[r.name,r.version]));
  writeFileSync(join(cwd,"package.json"),JSON.stringify({private:true,type:"module",dependencies:{openadminjs:cli.version}}));
  run("npm",["install","--registry=https://registry.npmjs.org","--ignore-scripts","--no-audit","--no-fund","--cache",join(cwd,"npm-cache")]);
  verifyConsumerLock(JSON.parse(readFileSync(join(cwd,"package-lock.json"),"utf8")),[cli]);
  const executable=join(cwd,"node_modules/openadminjs/dist/index.js");
  const generated=join(cwd,"generated");mkdirSync(generated);
  for(const pm of ["pnpm","npm","yarn"]) {
    const name="registry-"+pm;
    run(process.execPath,[executable,"create",name,"--pm",pm,"--db","sqlite","--admin-email","admin@example.test","--admin-password-env","OA_FIXTURE_PASSWORD","--skip-redis","--no-git","--non-interactive","--no-install","--runtime","registry"],{cwd:generated,quiet:true,label:"generate "+pm,env:{OA_FIXTURE_PASSWORD:randomBytes(24).toString("hex")}});
    validateScaffoldContract(readScaffoldContract(join(generated,name),versions),versions);
    result.scaffolds.push({packageManager:pm,status:"passed-generation-only"});save();console.log("Registry scaffold generation passed:",pm);
  }
  result.scaffoldGeneration="passed";save();
  if(plan.registryInstallReady) {
    result.registrySmoke="failed";save();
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
