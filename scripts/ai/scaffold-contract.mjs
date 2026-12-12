import { existsSync, lstatSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
const json=path=>JSON.parse(readFileSync(path,"utf8"));
const sections=["dependencies","devDependencies","optionalDependencies","peerDependencies"];
function runtimeKey(key,versions) {
  return Object.keys(versions).some(name=>key===name||key.startsWith(name+"@")||key.endsWith("/"+name)||key.includes(">"+name))||key==="@openadminjs/*";
}
export function validateScaffoldContract(data,versions) {
  const root=data.manifests.find(m=>m.path==="package.json")?.data;
  if(!root)throw Error("Missing scaffold root manifest");
  for(const [name,version] of Object.entries(versions)) {
    if(root.dependencies?.[name]!==version)throw Error("Missing exact root runtime pin: "+name);
  }
  function inspectOverrides(value,path) {
    if(!value||typeof value!=="object")return;
    for(const [key,entry] of Object.entries(value)) {
      if(runtimeKey(key,versions))throw Error("Unexpected runtime override in "+path+": "+key);
      if(entry&&typeof entry==="object")inspectOverrides(entry,path);
    }
  }
  for(const {path,data:manifest} of data.manifests) {
    for(const section of sections)for(const [name,value] of Object.entries(manifest[section]??{})) {
      if(Object.hasOwn(versions,name)&&value!==versions[name])throw Error("Incorrect runtime pin in "+path+": "+name);
    }
    for(const overrides of [manifest.overrides,manifest.resolutions,manifest.pnpm?.overrides])inspectOverrides(overrides,path);
  }
  for(const key of Object.keys(data.paths??{}))if(runtimeKey(key,versions))throw Error("Local runtime TypeScript alias: "+key);
  if(data.localPaths.length)throw Error("Unexpected runtime source or archive path: "+data.localPaths.join(", "));
}
export function readScaffoldContract(root,versions) {
  const manifests=[{path:"package.json",data:json(join(root,"package.json"))}];
  for(const dir of ["apps","packages","examples"]) {
    const folder=join(root,dir);
    if(!existsSync(folder))continue;
    for(const entry of readdirSync(folder,{withFileTypes:true})) {
      if(!entry.isDirectory())continue;
      const path=dir+"/"+entry.name+"/package.json";
      if(existsSync(join(root,path)))manifests.push({path,data:json(join(root,path))});
    }
  }
  const paths=json(join(root,"tsconfig.base.json")).compilerOptions?.paths??{};
  const candidates=[...Object.keys(versions).map(name=>"packages/"+name.slice("@openadminjs/".length)),".openadminjs-runtime",".openadminjs-runtime-backup"];
  const localPaths=candidates.filter(path=>{try{lstatSync(join(root,path));return true;}catch(e){if(e.code==="ENOENT")return false;throw e;}});
  return {manifests,paths,localPaths};
}
