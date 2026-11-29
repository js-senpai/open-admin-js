import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {spawnSync} from "node:child_process";
import { projectArtifactSbom } from "./ai/artifact-sbom.mjs";
import { requireCleanConsumerAudit } from "./ai/consumer-audit.mjs";
import { verifyRuntimeArtifacts } from "./ai/runtime-artifacts.mjs";
const dir=resolve(process.argv[2]||"runtime-artifacts");
const { manifest, files }=verifyRuntimeArtifacts(dir);
const cwd=mkdtempSync(join(tmpdir(),"oajs-runtime-"));
try{
 const dependencies={};
 for(const [name,file] of files)dependencies[name]="file:"+file.path;
 writeFileSync(join(cwd,"package.json"),JSON.stringify({name:"openadminjs-runtime-consumer-fixture",version:"0.0.0",private:true,type:"module",dependencies}));
 const install=spawnSync("npm",["install","--ignore-scripts","--no-audit","--no-fund"],{cwd,stdio:"inherit"});
 assert.equal(install.status,0);
 if(process.env.OPENADMIN_RELEASE_SECURITY_GATE==="true") requireCleanConsumerAudit(cwd);
 writeFileSync(join(cwd,"smoke.mjs"),readFileSync(new URL("./runtime-consumer.mjs",import.meta.url)));
 const result=spawnSync(process.execPath,["smoke.mjs"],{cwd,stdio:"inherit"});assert.equal(result.status,0);
 // Inventory the installed combined consumer rather than the workspace.
 const sbom=spawnSync("npm",["sbom","--omit=dev","--sbom-format=cyclonedx"],{cwd,encoding:"utf8",maxBuffer:32*1024*1024,stdio:["ignore","pipe","inherit"]});
 assert.equal(sbom.status,0,"Runtime consumer SBOM generation failed");
 const bom=JSON.parse(sbom.stdout);
 assert.equal(bom.bomFormat,"CycloneDX");
 assert.ok(Array.isArray(bom.components)&&Array.isArray(bom.dependencies),"Missing SBOM graph");
 for(const [name,entry] of Object.entries(manifest)){
  const projected=projectArtifactSbom(bom,{name,version:entry.version,integrity:files.get(name).integrity});
  writeFileSync(join(dir,entry.archive+".cdx.json"),JSON.stringify(projected,null,2)+"\n");
 }
 writeFileSync(join(dir,"runtime-consumer.cdx.json"),JSON.stringify(bom,null,2)+"\n");
}finally{rmSync(cwd,{recursive:true,force:true});}
