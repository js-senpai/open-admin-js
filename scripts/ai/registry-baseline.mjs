import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { runtimeNames, historicalCandidate } from "./baseline-lib.mjs";

const out=resolve(process.argv[2]||"baseline-artifacts");
const cli=resolve(process.argv[3]||"reference-cli");
const runtime=resolve(process.argv[4]||"reference-runtime");
mkdirSync(out,{recursive:true});
const hash=(bytes,algorithm,encoding)=>createHash(algorithm).update(bytes).digest(encoding);
function archived(dir, file, sha256) {
  if(!/^[a-z0-9.-]+\.tgz$/.test(file)||!/^[a-f0-9]{64}$/.test(sha256)) throw Error("Invalid reference manifest");
  const bytes=readFileSync(join(dir,file));
  if(hash(bytes,"sha256","hex")!==sha256) throw Error("Reference checksum mismatch");
  return "sha512-"+hash(bytes,"sha512","base64");
}
function reference(name,version) {
  try {
    if(name==="openadminjs") {
      const file=name+"-"+version+".tgz";
      const sums=readFileSync(join(cli,"SHA256SUMS"),"utf8").split(/\r?\n/);
      const expected=sums.map(line=>line.match(/^([a-f0-9]{64})\s+\*?(?:\.\/)?([^\s]+)$/)).find(m=>m?.[2]===file);
      return expected?{integrity:archived(cli,file,expected[1]),status:"verified"}:{integrity:null,status:"reference-missing"};
    }
    const manifest=JSON.parse(readFileSync(join(runtime,"runtime-manifest.json"),"utf8"));
    const entry=manifest[name];
    if(!entry||entry.version!==version||entry.archive!==name.slice(1).replace("/","-")+"-"+version+".tgz") return {integrity:null,status:"reference-missing"};
    return {integrity:archived(runtime,entry.archive,entry.sha256),status:"verified"};
  } catch(e) { return {integrity:null,status:e.code==="ENOENT"?"reference-missing":"reference-invalid"}; }
}
async function metadata(name) {
  for(let attempt=0;attempt<2;attempt++) {
    try {
      const response=await fetch("https://registry.npmjs.org/"+encodeURIComponent(name),{headers:{accept:"application/vnd.npm.install-v1+json"},redirect:"error",signal:AbortSignal.timeout(15000)});
      if(response.status===404) return {versions:{}, "dist-tags":{}};
      if(!response.ok) throw Error("Registry HTTP "+response.status);
      const body=await response.json();
      if(!body||typeof body.versions!=="object"||!body.versions) throw Error("Invalid metadata");
      return body;
    } catch { if(attempt===1)return null; }
  }
}
const {classifyRegistry}=await import("./baseline-lib.mjs");
const sourceVersions=Object.fromEntries(["cli",...runtimeNames].map(dir=>JSON.parse(readFileSync("packages/"+dir+"/package.json","utf8"))).map(pkg=>[pkg.name,pkg.version]));
const packages=Object.entries(historicalCandidate).map(([name,version])=>({name,version}));
const rows=[];
for(const pkg of packages) {
  const ref=reference(pkg.name,pkg.version);
  const registry=await metadata(pkg.name);
  rows.push({name:pkg.name,version:pkg.version,reference:ref.status,...classifyRegistry(registry,pkg.version,ref.integrity)});
}
const report={head:process.env.GITHUB_SHA??null,checkedAt:new Date().toISOString(),referenceRun:45856669005,scope:"historical-rc1",sourceVersions,packages:rows};
writeFileSync(join(out,"registry.json"),JSON.stringify(report,null,2)+"\n");
console.table(rows.map(r=>({name:r.name,version:r.version,latest:r.distTags.latest??"-",next:r.distTags.next??"-",status:r.status,reference:r.reference})));
if(rows.some(r=>["mismatch","unavailable"].includes(r.status)||r.reference==="reference-invalid")) process.exitCode=1;
// Missing or staged-only versions are evidence, not a successful release.
