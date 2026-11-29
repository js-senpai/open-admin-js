import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync, symlinkSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { verifyRuntimeArtifacts, runtimeNames } from './runtime-artifacts.mjs';
import { member, archive as tarball } from './runtime-members.fixture.mjs';

function bytesFor(name, version) {
  return tarball([member('package/package.json', JSON.stringify({ name, version, dependencies: {} })), member('package/dist/index.js', 'export {};')]);
}

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'oa-artifacts-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const manifest = Object.fromEntries(runtimeNames.map(name => {
    const version = '1.2.3-rc.1';
    const archive = name.slice(1).replace('/', '-') + '-' + version + '.tgz';
    const bytes = bytesFor(name, version);
    writeFileSync(join(dir, archive), bytes);
    return [name, { version, archive, sha256: createHash('sha256').update(bytes).digest('hex'), dependencies: {} }];
  }));
  const save = () => writeFileSync(join(dir, 'runtime-manifest.json'), JSON.stringify(manifest));
  save();
  return { dir, manifest, save, first: Object.values(manifest)[0] };
}
test('verifies exact archive set and permits evidence sidecars', t => {
  const f = fixture(t);
  writeFileSync(join(f.dir, 'runtime-consumer.cdx.json'), '{}');
  const result = verifyRuntimeArtifacts(f.dir);
  assert.equal(result.files.size, 13);
  assert.deepEqual(result.manifest, f.manifest);
});
test('rejects omitted or additional manifest packages', t => {
  const f = fixture(t);
  const name = runtimeNames[0];
  const entry = f.manifest[name];
  delete f.manifest[name]; f.save();
  assert.throws(() => verifyRuntimeArtifacts(f.dir));
  f.manifest[name] = entry; f.manifest['@openadminjs/unexpected'] = entry; f.save();
  assert.throws(() => verifyRuntimeArtifacts(f.dir));
});
test('rejects missing, extra and modified archives', t => {
  const f = fixture(t);
  const path = join(f.dir, f.first.archive);
  rmSync(path); assert.throws(() => verifyRuntimeArtifacts(f.dir));
  writeFileSync(path, 'changed'); assert.throws(() => verifyRuntimeArtifacts(f.dir));
  writeFileSync(path, bytesFor(runtimeNames[0], f.first.version));
  writeFileSync(join(f.dir, 'unexpected.tgz'), 'extra'); assert.throws(() => verifyRuntimeArtifacts(f.dir), /Unexpected runtime archive set/);
});
test('rejects malformed entry, checksum and path', t => {
  const f = fixture(t);
  const entry = { ...f.first };
  for (const patch of [{ archive: '../outside.tgz' }, { sha256: 'bad' }, { version: 'latest' }, { dependencies: [] }, { dependencies: { foo: 42 } }]) {
    Object.assign(f.first, entry, patch); f.save();
    assert.throws(() => verifyRuntimeArtifacts(f.dir));
  }
});
test('rejects symbolic links and directories in place of archives', t => {
  const f = fixture(t);
  const path = join(f.dir, f.first.archive);
  rmSync(path); symlinkSync(join(f.dir, Object.values(f.manifest)[1].archive), path);
  assert.throws(() => verifyRuntimeArtifacts(f.dir));
  rmSync(path); mkdirSync(path); assert.throws(() => verifyRuntimeArtifacts(f.dir));
});
test('rejects manifest symlink', t => {
  const f = fixture(t);
  rmSync(join(f.dir, 'runtime-manifest.json'));
  writeFileSync(join(f.dir, 'other.json'), JSON.stringify(f.manifest));
  symlinkSync(join(f.dir, 'other.json'), join(f.dir, 'runtime-manifest.json'));
  assert.throws(() => verifyRuntimeArtifacts(f.dir));
});
test('rejects a matching checksum with a mismatched package identity', t => {
  const f = fixture(t);
  const bytes = bytesFor(runtimeNames[1], f.first.version);
  writeFileSync(join(f.dir, f.first.archive), bytes);
  f.first.sha256 = createHash('sha256').update(bytes).digest('hex'); f.save();
  assert.throws(() => verifyRuntimeArtifacts(f.dir), /metadata mismatch/);
});
