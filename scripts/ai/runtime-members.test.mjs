import test from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { inspectRuntimeArchive } from './runtime-members.mjs';
import { member, archive } from './runtime-members.fixture.mjs';

const name = '@openadminjs/resource';
const entry = { version: '1.2.3-rc.1', dependencies: { foo: '1.0.0' } };
const pkg = { name, ...entry };
const manifest = (value = pkg) => member('package/package.json', JSON.stringify(value));
const file = (path = 'package/dist/index.js', data = 'export {};', type = '0') => member(path, data, type);

test('accepts a regular archive with matching metadata', () => {
  assert.doesNotThrow(() => inspectRuntimeArchive(archive([manifest(), file()]), name, entry));
});
test('rejects traversal, ambiguous paths, duplicate names, links and extension headers', () => {
  for (const path of ['../package/dist/index.js', '/package/dist/index.js', 'package/dist/../x.js', 'package/dist//a.js', 'package/dist/a\\b.js', 'package/dist/CON.js', 'package/dist/a.', 'package/dist/.env', 'package/node_modules/x.js']) {
    assert.throws(() => inspectRuntimeArchive(archive([manifest(), file(path)]), name, entry), /member/i);
  }
  for (const members of [[file(), file('package/dist/INDEX.js')], [file('package/dist/link', '', '2')], [file('package/dist/link', '', '1')], [file('package/dist/pax', '', 'x')]]) {
    assert.throws(() => inspectRuntimeArchive(archive([manifest(), ...members]), name, entry));
  }
});
test('rejects mismatched identity, dependencies, scripts and missing metadata', () => {
  for (const value of [{ ...pkg, name: '@openadminjs/other' }, { ...pkg, version: '2.0.0' }, { ...pkg, dependencies: {} }, { ...pkg, scripts: { preinstall: 'echo fixture' } }, { ...pkg, bundledDependencies: ['foo'] }]) {
    assert.throws(() => inspectRuntimeArchive(archive([manifest(value), file()]), name, entry));
  }
  assert.throws(() => inspectRuntimeArchive(archive([file()]), name, entry));
  assert.throws(() => inspectRuntimeArchive(archive([manifest(), manifest(), file()]), name, entry));
});
test('rejects corrupt or truncated archive and nonzero trailer', () => {
  const bad = file(); bad[0] ^= 1;
  for (const bytes of [Buffer.from('not gzip'), archive([manifest(), bad]), gzipSync(Buffer.concat([manifest(), file()])), gzipSync(Buffer.concat([manifest(), file(), Buffer.alloc(1024), Buffer.from('x')]))]) {
    assert.throws(() => inspectRuntimeArchive(bytes, name, entry));
  }
});
test('accepts a real npm pack artifact without network access', t => {
  const dir = mkdtempSync(join(tmpdir(), 'oa-member-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'dist'));
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ ...pkg, files: ['dist'] }));
  writeFileSync(join(dir, 'dist', 'index.js'), 'export {};');
  const result = spawnSync('npm', ['pack', '--ignore-scripts', '--offline', '--silent'], { cwd: dir, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotThrow(() => inspectRuntimeArchive(readFileSync(join(dir, result.stdout.trim())), name, entry));
});

test('rejects recognizable credentials and confidential filenames in runtime archives', () => {
  const fake = 'gh' + 'p_' + 'Z'.repeat(36);
  assert.throws(() => inspectRuntimeArchive(archive([manifest(), file('package/dist/index.js', Buffer.from(fake))]), name, entry), /github-token/);
  assert.throws(() => inspectRuntimeArchive(archive([manifest(), file(), file('package/dist/fixture.p12', 'ordinary')]), name, entry), /member path/);
});
