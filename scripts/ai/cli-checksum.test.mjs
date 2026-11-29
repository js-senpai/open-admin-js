import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {verifyCliArchive} from './archive-secrets.mjs';
test('accepts exact GNU sha256sum ./archive output but no other path or extra line',t=>{
  const dir=mkdtempSync(join(tmpdir(),'oa-checksum-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const src=join(dir,'src'),out=join(dir,'out');mkdirSync(src);mkdirSync(out);
  writeFileSync(join(src,'package.json'),JSON.stringify({name:'openadminjs',version:'1.0.0'}));
  const name=execFileSync('npm',['pack','--offline','--ignore-scripts','--silent','--pack-destination',out],{cwd:src,encoding:'utf8'}).trim();
  const file=join(out,'SHA256SUMS');
  const line=execFileSync('sha256sum',['./'+name],{cwd:out,encoding:'utf8'});
  writeFileSync(file,line);assert.doesNotThrow(()=>verifyCliArchive(out));
  for(const invalid of [line.replace('./','../'),line+line,line.replace('./','subdir/'),line.replace('./','/'),line.replace('./','././')]){writeFileSync(file,invalid);assert.throws(()=>verifyCliArchive(out),/checksum mismatch/);}
  writeFileSync(file,line.replace('./',''));assert.doesNotThrow(()=>verifyCliArchive(out));
});
