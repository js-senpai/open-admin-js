import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync, spawnSync} from 'node:child_process';
import {assertNoRecognizableSecrets, assertPublicMemberPath, verifyCliArchive} from './archive-secrets.mjs';
const fake = 'gh' + 'p_' + 'Z'.repeat(36);
function candidate(t, path='index.js', content='export {};') {
  const dir=mkdtempSync(join(tmpdir(),'oa-cli-secret-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const src=join(dir,'src'), out=join(dir,'out');mkdirSync(src);mkdirSync(out);
  writeFileSync(join(src,'package.json'),JSON.stringify({name:'openadminjs',version:'1.0.0',files:['*']}));
  writeFileSync(join(src,path),content);
  const name=execFileSync('npm',['pack','--offline','--ignore-scripts','--silent','--pack-destination',out],{cwd:src,encoding:'utf8'}).trim();
  const file=join(out,name);
  const checksum=()=>writeFileSync(join(out,'SHA256SUMS'),createHash('sha256').update(readFileSync(file)).digest('hex')+'  '+name+'\n');
  checksum();return {out,file,checksum};
}
test('recognizes secret in binary bytes without revealing value',()=>{
  assert.throws(()=>assertNoRecognizableSecrets(Buffer.concat([Buffer.from([0,255]),Buffer.from(fake)])),e=>e.message==='Archive credential pattern: github-token'&&!e.message.includes(fake));
  assert.doesNotThrow(()=>assertNoRecognizableSecrets(Buffer.from('sk_test_ci_placeholder')));
});
test('rejects sensitive filenames and accepts explicit environment examples',()=>{
  for(const path of ['package/.ENV','package/template/.env.local','package/dist/client.PEM','package/template/.ssh/config','package/id_ed25519','package/.git-credentials','package/.aws/config','package/.netrc','package/store.p12','package/../x','package/a\\b'])assert.throws(()=>assertPublicMemberPath(path));
  for(const path of ['package/template/.env.example','package/template/.env.production.example','package/dist/index.js'])assert.doesNotThrow(()=>assertPublicMemberPath(path));
});
test('accepts real offline npm pack and rejects extra archive',t=>{
  const f=candidate(t);assert.doesNotThrow(()=>verifyCliArchive(f.out));writeFileSync(join(f.out,'extra.tgz'),'fixture');assert.throws(()=>verifyCliArchive(f.out));
});
test('rejects archive credential and CLI output is redacted',t=>{
  const f=candidate(t,'index.js',Buffer.from(fake));assert.throws(()=>verifyCliArchive(f.out),/github-token/);
  const r=spawnSync(process.execPath,[new URL('./archive-secrets.mjs',import.meta.url).pathname,f.out],{encoding:'utf8'});assert.equal(r.status,1);assert.ok(!(r.stdout+r.stderr).includes(fake));
});
test('rejects a packaged private key filename even without credential pattern',t=>{
  const f=candidate(t,'fixture.p12','ordinary');assert.throws(()=>verifyCliArchive(f.out),/member path/);
});
test('rejects bad checksum, symlink and malformed archive',t=>{
  const f=candidate(t);const good=readFileSync(f.file);writeFileSync(f.file,'bad');assert.throws(()=>verifyCliArchive(f.out),/checksum/i);f.checksum();assert.throws(()=>verifyCliArchive(f.out));
  rmSync(f.file);writeFileSync(join(f.out,'target'),good);symlinkSync(join(f.out,'target'),f.file);assert.throws(()=>verifyCliArchive(f.out));
});
test('fails closed on expanded archive limits',t=>{
  const f=candidate(t);writeFileSync(f.file,gzipSync(Buffer.alloc(8192)));f.checksum();assert.throws(()=>verifyCliArchive(f.out,{maxExpandedBytes:4096}));
});
