// Only for first-time package registration; normal releases use OIDC.
import {resolve} from "node:path";
import { verifyRuntimeArtifacts, runtimeNames as names } from "./ai/runtime-artifacts.mjs";
import {spawnSync} from "node:child_process";

const dir=resolve(process.argv[2]||"runtime-artifacts");
const { files }=verifyRuntimeArtifacts(dir);
const registry="--registry=https://registry.npmjs.org";
// Preflight every artifact before staging anything. Query public registry metadata
// without the bootstrap credential; skip existing names, including placeholders.
const publicEnv={...process.env};
delete publicEnv.NODE_AUTH_TOKEN;
const missing=[];
for(const name of names){
 const r=spawnSync("npm",["view",name,"versions","--json",registry],{encoding:"utf8",env:publicEnv});
 if(r.status===0){console.log("Existing name, skip bootstrap: "+name);continue;}
 if(r.error||!/E404/.test(r.stderr||""))throw Error("Registry lookup failed: "+name);
 missing.push(name);
}
for(const name of missing){
 const r=spawnSync("npm",["stage","publish",files.get(name).path,"--access","public","--tag","next","--ignore-scripts",registry],{stdio:"inherit"});
 if(r.error||r.status!==0)throw Error("Stage failed: "+name);
}
console.log("Staged "+missing.length+" new names. Approve in npm with 2FA; existing names were not modified.");
