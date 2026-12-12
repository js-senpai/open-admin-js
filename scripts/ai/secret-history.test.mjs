import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';
import { scanHistory } from './secret-history.mjs';

const secret = 'gh' + 'p_' + 'Z'.repeat(36);
const cli = fileURLToPath(new URL('./secret-history.mjs', import.meta.url));
function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'oa-history-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
  git('init', '-b', 'main'); git('config', 'user.name', 'Fixture'); git('config', 'user.email', 'fixture@example.invalid');
  const commit = (content, message = 'fixture') => { writeFileSync(join(cwd, 'data'), content); git('add', 'data'); git('commit', '-m', message); };
  commit('clean');
  return { cwd, git, commit };
}
test('clean history and duplicate blob content are scanned once', t => {
  const f = fixture(t); f.commit('other'); f.commit('clean');
  const result = scanHistory(f.cwd);
  assert.equal(result.findings.length, 0); assert.equal(result.blobs, 2);
});
test('detects removed credentials and redacts CLI output', t => {
  const f = fixture(t); f.commit(secret); f.commit('removed');
  assert.equal(scanHistory(f.cwd).findings.length, 1);
  const run = spawnSync(process.execPath, [cli], { cwd: f.cwd, encoding: 'utf8' });
  assert.equal(run.status, 1); assert.match(run.stdout, /github-token/);
  assert.ok(!(run.stdout + run.stderr).includes(secret));
});
test('includes other refs and commit messages', t => {
  const f = fixture(t); f.git('checkout', '-b', 'other'); f.commit('ordinary', secret); f.git('checkout', 'main');
  assert.ok(scanHistory(f.cwd).findings.some(x => x.type === 'commit'));
});
test('scans binary blobs instead of dropping them', t => {
  const f = fixture(t); f.commit(Buffer.concat([Buffer.from([0, 255]), Buffer.from(secret)]));
  assert.ok(scanHistory(f.cwd).findings.some(x => x.type === 'blob'));
});
test('rejects shallow histories', t => {
  const f = fixture(t); const dst = join(f.cwd, 'shallow');
  f.git('clone', '--depth=1', 'file://' + f.cwd, dst);
  assert.throws(() => scanHistory(dst), /shallow/);
});
test('fails closed on bounded object limits', t => {
  const f = fixture(t); f.commit('x'.repeat(1024));
  assert.throws(() => scanHistory(f.cwd, { maxObjectBytes: 512 }), /limit/);
  assert.throws(() => scanHistory(f.cwd, { maxObjects: 1 }), /limit/);
});
test('scans annotated tags and ignores replacement objects', t => {
  const f = fixture(t); f.commit(secret); const old = f.git('rev-parse', 'HEAD');
  f.commit('clean replacement'); f.git('replace', old, f.git('rev-parse', 'HEAD'));
  f.git('tag', '-a', 'fixture-tag', '-m', secret, 'HEAD');
  const result = scanHistory(f.cwd);
  assert.ok(result.findings.some(x => x.type === 'tag'));
  assert.ok(result.findings.some(x => x.type === 'blob'));
});
test('missing object fails closed without dumping Git output', t => {
  const f = fixture(t); const blob = f.git('rev-parse', 'HEAD:data');
  rmSync(join(f.cwd, '.git', 'objects', blob.slice(0, 2), blob.slice(2)));
  const run = spawnSync(process.execPath, [cli], { cwd: f.cwd, encoding: 'utf8' });
  assert.equal(run.status, 2); assert.equal(run.stdout, '');
  assert.match(run.stderr, /^History scan incomplete:/);
});
