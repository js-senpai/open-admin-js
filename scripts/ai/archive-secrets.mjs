import {createHash} from 'node:crypto';
import {lstatSync, readFileSync, readdirSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {gunzipSync} from 'node:zlib';
import {execFileSync} from 'node:child_process';
import {credentialRules} from './credential-rules.mjs';

const MiB=1024*1024;
// Scan raw expanded bytes, including binary bodies and tar metadata, without extraction.
export function assertNoRecognizableSecrets(bytes) {
  const text=bytes.toString('latin1');
  for(const [id,pattern] of credentialRules) if(pattern.test(text)) throw Error('Archive credential pattern: '+id);
}
export function assertPublicMemberPath(path) {
  const parts=path.replace(/\/$/,'').toLowerCase().split('/');
  if(parts[0]!=='package'||parts.some(p=>!p||p==='.'||p==='..'||/[\\\x00-\x1f\x7f]/.test(p)||['.ssh','.aws','.git','.netrc','.git-credentials','id_rsa','id_ed25519','id_ecdsa','id_dsa'].includes(p)||(/^(?:\.env)(?:\.|$)/.test(p)&&!['.env.example','.env.production.example'].includes(p))||/\.(?:pem|key|p12|pfx|jks|kdbx)$/.test(p))) throw Error('Forbidden or invalid archive member path');
}
function readRegular(path, max) {
  const st=lstatSync(path);
  if(!st.isFile()||st.size>max)throw Error('Invalid candidate file');
  return readFileSync(path);
}
export function verifyCliArchive(directory,{maxExpandedBytes=128*MiB}={}) {
  const dir=resolve(directory);
  const files=readdirSync(dir).filter(n=>/\.tgz$/i.test(n));
  if(files.length!==1||!/^openadminjs-\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?\.tgz$/.test(files[0])) throw Error('Invalid CLI archive set');
  const name=files[0], path=join(dir,name), bytes=readRegular(path,128*MiB);
  const hash=createHash('sha256').update(bytes).digest('hex');
  const checksum=readRegular(join(dir,'SHA256SUMS'),4096).toString('utf8');
  // CI uses sha256sum ./*.tgz; permit only that exact relative prefix or the basename.
  if(checksum!==hash+'  '+name+'\n'&&checksum!==hash+'  ./'+name+'\n')throw Error('CLI checksum mismatch');
  assertNoRecognizableSecrets(gunzipSync(bytes,{maxOutputLength:maxExpandedBytes}));
  // GNU tar handles npm's long-path metadata. Never extract or print member names.
  const listing=execFileSync('tar',['--list','--gzip','--file',path,'--quoting-style=escape'],{encoding:'utf8',maxBuffer:8*MiB,timeout:30000,stdio:['ignore','pipe','pipe'],env:{...process.env,LC_ALL:'C'}});
  const members=listing.trimEnd().split('\n');
  if(members.length>20000||!members.includes('package/package.json'))throw Error('Invalid CLI member inventory');
  for(const member of members)assertPublicMemberPath(member);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  try{if(!process.argv[2])throw Error('Candidate directory required');verifyCliArchive(process.argv[2]);console.log('CLI archive credential preflight passed');}
  catch(error){const message=error?.message;console.error(/^Archive credential pattern: [a-z-]+$/.test(message)?message:'CLI archive preflight failed; investigate privately.');process.exitCode=1;}
}
