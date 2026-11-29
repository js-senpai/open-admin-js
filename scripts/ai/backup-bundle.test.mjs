import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,symlinkSync,linkSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {seal,verify} from './backup-bundle.mjs';
const key='a'.repeat(48);
function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'oa-backup-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 mkdirSync(join(dir,'storage'));
 writeFileSync(join(dir,'database.dump'),'PGDMPfixture');
 writeFileSync(join(dir,'files.tsv'),`uploads/${key}\t3\n`);
 writeFileSync(join(dir,'storage',key),'abc');
 return dir;
}
test('seal and verify; do not overwrite manifest',t=>{const d=fixture(t);assert.equal(seal(d),1);assert.equal(verify(d),1);const before=readFileSync(join(d,'manifest.json'));assert.throws(()=>seal(d));assert.deepEqual(readFileSync(join(d,'manifest.json')),before);});
test('reject same-length changed storage or dump',t=>{const d=fixture(t);seal(d);writeFileSync(join(d,'storage',key),'xyz');assert.throws(()=>verify(d));writeFileSync(join(d,'storage',key),'abc');writeFileSync(join(d,'database.dump'),'PGDMPchanged');assert.throws(()=>verify(d));});
test('reject missing, extra and wrong-sized objects',t=>{const d=fixture(t);const p=join(d,'storage',key);rmSync(p);assert.throws(()=>seal(d));writeFileSync(p,'abcd');assert.throws(()=>seal(d));writeFileSync(p,'abc');writeFileSync(join(d,'storage','b'.repeat(48)),'x');assert.throws(()=>seal(d));});
test('reject duplicate, traversal and noncanonical inventory',t=>{const d=fixture(t);for(const s of [`uploads/${key}\t3\nuploads/${key}\t3\n`,'../secret\t3\n',`uploads/${key}\t03\n`]){writeFileSync(join(d,'files.tsv'),s);assert.throws(()=>seal(d));}});
test('reject links and unexpected root entries',t=>{const d=fixture(t);const p=join(d,'storage',key);rmSync(p);symlinkSync(join(d,'database.dump'),p);assert.throws(()=>seal(d));rmSync(p);linkSync(join(d,'database.dump'),p);assert.throws(()=>seal(d));rmSync(p);writeFileSync(p,'abc');mkdirSync(join(d,'extra'));assert.throws(()=>seal(d));});
test('reject malformed manifest, invalid dump and linked storage root',t=>{const d=fixture(t);writeFileSync(join(d,'database.dump'),'wrong');assert.throws(()=>seal(d));writeFileSync(join(d,'database.dump'),'PGDMPfixture');seal(d);writeFileSync(join(d,'manifest.json'),'{}');assert.throws(()=>verify(d));rmSync(join(d,'storage'),{recursive:true});symlinkSync(d,join(d,'storage'));assert.throws(()=>verify(d));});
test('empty storage is supported',t=>{const d=fixture(t);rmSync(join(d,'storage',key));writeFileSync(join(d,'files.tsv'),'');assert.equal(seal(d),0);assert.equal(verify(d),0);});
