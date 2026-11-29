import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync,mkdirSync,writeFileSync,readFileSync,copyFileSync,chmodSync,rmSync } from "node:fs";
import { join,dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
const source=fileURLToPath(new URL("../../",import.meta.url));
function fixture(t) {
  const parent=mkdtempSync(join(tmpdir(),"oa hook smoke "));
  t.after(()=>rmSync(parent,{recursive:true,force:true,maxRetries:3}));
  const root=join(parent,"working repo"),remote=join(parent,"remote repo.git");
  mkdirSync(root);
  const env={...process.env,GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:join(parent,"empty.gitconfig"),GIT_TERMINAL_PROMPT:"0"};
  for(const key of ["GIT_DIR","GIT_WORK_TREE","GIT_INDEX_FILE","GIT_PREFIX","GIT_CONFIG_COUNT","GIT_CONFIG_PARAMETERS"])delete env[key];
  function git(args,cwd=root,expect=0) {
    const r=spawnSync("git",args,{cwd,env,encoding:"utf8",timeout:120000});
    assert.ifError(r.error);
    if(expect===0)assert.equal(r.status,0,r.stderr);
    else assert.notEqual(r.status,0,"Expected git failure");
    return (r.stdout??"")+(r.stderr??"");
  }
  function put(path,body) {const file=join(root,path);mkdirSync(dirname(file),{recursive:true});writeFileSync(file,body);}
  git(["init","--initial-branch=main"]);
  git(["config","user.name","Hook Test"]);git(["config","user.email","hook@example.invalid"]);
  git(["config","core.autocrlf","false"]);git(["config","commit.gpgsign","false"]);
  git(["init","--bare",remote]);git(["config","receive.denyDeleteCurrent","ignore"],remote);git(["remote","add","origin",remote]);
  put(".gitignore","node_modules/\n.marker\n");
  put("package.json",JSON.stringify({private:true,packageManager:"pnpm@9.15.0",scripts:{lint:"node fixture.mjs lint",typecheck:"node fixture.mjs typecheck",test:"node fixture.mjs test"}}));
  put("fixture.mjs",'import {appendFileSync} from "node:fs"; appendFileSync(".marker",process.argv[2]+"\\n");\n');
  for(const path of [".githooks/pre-commit",".githooks/pre-push","scripts/ai/check-staged.mjs","scripts/ai/check-push.mjs"]) {
    const file=join(root,path);mkdirSync(dirname(file),{recursive:true});copyFileSync(join(source,path),file);if(path.startsWith(".githooks/"))chmodSync(file,0o755);
  }
  put("scripts/ai/policy.test.mjs",'import test from "node:test"; test("fixture policy",()=>{});\n');
  put("scripts/ai/check-policy.mjs",'console.log("fixture policy check");\n');
  git(["add","."]);git(["commit","-m","initial"]);
  git(["config","--local","core.hooksPath",".githooks"]);
  return {root,remote,git,put};
}
test("real pre-commit accepts clean staged data and blocks secrets without exposing or restaging them",t=>{
  const f=fixture(t);f.put("clean.txt","clean\n");f.git(["add","clean.txt"]);f.git(["commit","-m","clean"]);
  const secret="gh"+"p_"+"Z".repeat(36);
  f.put("bad.txt","++ "+secret+"\n");f.git(["add","bad.txt"]);
  const before=f.git(["write-tree"]);const output=f.git(["commit","-m","reject credential"],f.root,1);
  assert.match(output,/Staged validation failed/);assert.ok(!output.includes(secret));assert.equal(f.git(["write-tree"]),before);
  f.git(["reset","--","bad.txt"]);rmSync(join(f.root,"bad.txt"));
  f.put("bad.txt","trailing space \n");f.git(["add","bad.txt"]);f.git(["commit","-m","reject whitespace"],f.root,1);
});
test("real pre-push refuses dirty and non-HEAD refs; runs pnpm on clean HEAD and propagates failure",t=>{
  const f=fixture(t);
  f.put("dirty.txt","untracked\n");assert.match(f.git(["push","origin","main"],f.root,1),/clean working tree/i);rmSync(join(f.root,"dirty.txt"));
  f.git(["branch","old"]);f.put("next.txt","next\n");f.git(["add","next.txt"]);f.git(["commit","-m","next"]);
  assert.match(f.git(["push","origin","old"],f.root,1),/not HEAD/i);
  f.git(["push","origin","main"]);
  assert.equal(readFileSync(join(f.root,".marker"),"utf8").replace(/\r/g,""),"lint\ntypecheck\ntest\n");
  f.put("fixture.mjs","process.exit(7);\n");f.git(["add","fixture.mjs"]);f.git(["commit","-m","failing check"]);
  assert.match(f.git(["push","origin","main"],f.root,1),/Pre-push check failed/);
  f.git(["push","origin",":main"]); // deletion-only: no workspace checks
});
