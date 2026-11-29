import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {projectArtifactSbom} from './artifact-sbom.mjs';
const dir=mkdtempSync(join(tmpdir(),'oajs-sbom-'));
after(()=>rmSync(dir,{recursive:true,force:true}));
const npm=(cwd,args)=>execFileSync('npm',args,{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe']});
for(const [folder,pkg] of [['a',{name:'@fixture/a',version:'1.0.0'}],['b',{name:'fixture-b',version:'1.0.0',dependencies:{'@fixture/a':'1.0.0'}}]]){
 const cwd=join(dir,folder);mkdirSync(cwd);writeFileSync(join(cwd,'package.json'),JSON.stringify(pkg));
 npm(cwd,['pack','--ignore-scripts','--offline','--quiet','--pack-destination',dir]);
}
const cwd=join(dir,'consumer');mkdirSync(cwd);
writeFileSync(join(cwd,'package.json'),JSON.stringify({name:'fixture-consumer',version:'1.0.0',private:true,dependencies:{'@fixture/a':'file:../fixture-a-1.0.0.tgz','fixture-b':'file:../fixture-b-1.0.0.tgz'}}));
npm(cwd,['install','--offline','--ignore-scripts','--no-audit','--no-fund']);
const bom=JSON.parse(npm(cwd,['sbom','--omit=dev','--sbom-format=cyclonedx']));
const a=bom.components.find(c=>c.name==='@fixture/a');
const b=bom.components.find(c=>c.name==='fixture-b');
const candidate=c=>({name:c.name,version:c.version,integrity:'sha512-'+createHash('sha512').update(readFileSync(join(dir,c.name.replace(/^@/,'').replace('/','-')+'-'+c.version+'.tgz'))).digest('base64')});
test('real npm graph projects scoped leaf and dependent without unrelated packages',()=>{
 const leaf=projectArtifactSbom(bom,candidate(a));assert.equal(leaf.metadata.component.name,a.name);assert.deepEqual(leaf.components,[]);assert.equal(leaf.dependencies.length,1);
 const dep=projectArtifactSbom(bom,candidate(b));assert.deepEqual(dep.components.map(c=>c.name),[a.name]);assert.equal(dep.dependencies.length,2);assert.notEqual(dep.serialNumber,leaf.serialNumber);
});
test('wrong archive integrity fails',()=>assert.throws(()=>projectArtifactSbom(bom,{...candidate(b),integrity:candidate(a).integrity})));
test('missing direct edge fails',()=>{const x=structuredClone(bom);x.dependencies[0].dependsOn=[];assert.throws(()=>projectArtifactSbom(x,candidate(b)));});
test('unknown reachable dependency fails',()=>{const x=structuredClone(bom);x.dependencies.find(d=>d.ref===b['bom-ref']).dependsOn.push('missing');assert.throws(()=>projectArtifactSbom(x,candidate(b)));});
test('duplicate refs fail',()=>{const x=structuredClone(bom);x.components.push(a);assert.throws(()=>projectArtifactSbom(x,candidate(b)));});
test('missing leaf graph fails',()=>{const x=structuredClone(bom);x.dependencies=x.dependencies.filter(d=>d.ref!==a['bom-ref']);assert.throws(()=>projectArtifactSbom(x,candidate(b)));});
test('cycles terminate without repeating root',()=>{const x=structuredClone(bom);x.dependencies.find(d=>d.ref===a['bom-ref']).dependsOn.push(b['bom-ref']);const p=projectArtifactSbom(x,candidate(b));assert.equal(p.components.length,1);assert.equal(p.dependencies.length,2);});
