import { spawnSync,execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const git=(args)=>execFileSync("git",args,{encoding:"utf8",timeout:30000,maxBuffer:8*1024*1024}).trim();
function clean() {
  if(git(["status","--porcelain=v1","--untracked-files=normal","--ignore-submodules=none"]))throw Error("Pre-push requires a clean working tree (including untracked files)");
}
function validateRefs(input) {
  const refs=input.split(/\r?\n/).filter(Boolean).map(line=>{
    const parts=line.trim().split(/\s+/);
    if(parts.length!==4||!(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/).test(parts[1]))throw Error("Invalid Git pre-push input");
    return parts[1];
  }).filter(oid=>!/^0+$/.test(oid));
  if(!refs.length)return false;
  const head=git(["rev-parse","--verify","HEAD"]);
  for(const oid of refs) {
    const commit=git(["rev-parse","--verify",oid+"^{commit}"]);
    if(commit!==head)throw Error("Pre-push ref is not HEAD; check out and push the intended commit separately");
  }
  return true;
}
try {
  if(process.argv.includes("--git-hook")&&!validateRefs(readFileSync(0,"utf8"))) {
    console.log("No non-deletion refs to verify");
    process.exit(0);
  }
  clean();
  const checks=[[process.execPath,["--test","scripts/ai/policy.test.mjs"]],[process.execPath,["scripts/ai/check-policy.mjs"]],...["lint","typecheck","test"].map(x=>["pnpm",[x]])];
  for(const [command,args] of checks) {
    const result=spawnSync(command,args,{stdio:["ignore","inherit","inherit"],timeout:15*60*1000,shell:process.platform==="win32"&&command==="pnpm"});
    if(result.error||result.status!==0)throw Error("Pre-push check failed: "+args.join(" ")+". Ensure pinned pnpm and dependencies are installed; see CI for full verification.");
  }
  clean();
} catch(e) {console.error(e.message);process.exitCode=1;}
