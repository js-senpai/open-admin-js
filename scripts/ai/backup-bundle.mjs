import {constants,openSync,closeSync,fstatSync,lstatSync,readSync,opendirSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const MiB=1024*1024, maxObjects=100_000, maxInventory=16*MiB, maxManifest=32*MiB;
const keyPattern=/^[a-f0-9]{48}$/;
const fail=()=>{throw new Error('Invalid or inconsistent backup bundle');};
function directory(path){const s=lstatSync(path);if(!s.isDirectory()||s.isSymbolicLink())fail();}
function names(path,limit){
 directory(path);const dir=opendirSync(path), result=[];
 try{for(let entry;(entry=dir.readSync())!==null;){if(result.length>=limit)fail();result.push(entry.name);}}finally{dir.closeSync();}
 return result.sort();
}
function read(path,max,{collect=false,prefix}={}){
 const initial=lstatSync(path);if(!initial.isFile()||initial.nlink!==1)fail();
 const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{
  const start=fstatSync(fd);if(!start.isFile()||start.nlink!==1||start.size>max||start.ino!==initial.ino||start.dev!==initial.dev)fail();
  const hash=createHash('sha256'),buf=Buffer.alloc(Math.min(256*1024,Math.max(start.size,1))),chunks=[];
  let total=0;
  while(total<start.size){const n=readSync(fd,buf,0,Math.min(buf.length,start.size-total),null);if(!n)fail();const bytes=buf.subarray(0,n);if(total===0&&prefix&&!bytes.subarray(0,prefix.length).equals(prefix))fail();hash.update(bytes);if(collect)chunks.push(Buffer.from(bytes));total+=n;}
  if(prefix&&total<prefix.length)fail();
  const end=fstatSync(fd);if(readSync(fd,buf,0,1,null)!==0||end.size!==start.size||end.mtimeMs!==start.mtimeMs||end.ctimeMs!==start.ctimeMs||end.nlink!==1)fail();
  return {size:total,sha256:hash.digest('hex'),...(collect?{bytes:Buffer.concat(chunks)}:{})};
 }finally{closeSync(fd);}
}
function snapshot(root,withManifest){
 const expected=['database.dump','files.tsv','storage',...(withManifest?['manifest.json']:[])].sort();
 if(JSON.stringify(names(root,expected.length))!==JSON.stringify(expected))fail();
 const database=read(join(root,'database.dump'),1024**4,{prefix:Buffer.from('PGDMP')});
 const {bytes,...inventory}=read(join(root,'files.tsv'),maxInventory,{collect:true});
 const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes), rows=new Map();
 if(text&&!text.endsWith('\n'))fail();
 for(const line of text?text.slice(0,-1).split('\n'):[]){
  const m=/^uploads\/([a-f0-9]{48})\t(0|[1-9][0-9]{0,7})$/.exec(line);
  if(!m||rows.has(m[1])||rows.size>=maxObjects||Number(m[2])>10*MiB)fail();rows.set(m[1],Number(m[2]));
 }
 const storage=join(root,'storage'),keys=names(storage,maxObjects);
 if(keys.length!==rows.size)fail();
 const objects=keys.map(key=>{if(!keyPattern.test(key)||!rows.has(key))fail();const info=read(join(storage,key),10*MiB);if(info.size!==rows.get(key))fail();return {key,...info};});
 return {version:1,database,inventory,objects};
}
const encode=value=>JSON.stringify(value,null,2)+'\n';
export function seal(root){
 const manifest=snapshot(root,false),data=encode(manifest);if(Buffer.byteLength(data)>maxManifest)fail();
 writeFileSync(join(root,'manifest.json'),data,{flag:'wx',mode:0o600});return manifest.objects.length;
}
export function verify(root){
 const current=snapshot(root,true),stored=read(join(root,'manifest.json'),maxManifest,{collect:true});
 if(!stored.bytes.equals(Buffer.from(encode(current))))fail();return current.objects.length;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{const [action,root,...extra]=process.argv.slice(2);if(!root||extra.length||!['seal','verify'].includes(action))fail();const count=(action==='seal'?seal:verify)(resolve(root));console.log(`Backup ${action}: ${count} objects checked`);}
 catch{console.error('Backup check failed; inspect the private bundle locally.');process.exitCode=1;}
}
