import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { auditScaffold } from './scaffold-audit.mjs';

const clean = { metadata: { vulnerabilities: { info: 0, low: 0, moderate: 0, high: 0, critical: 0 } }, advisories: {} };
const response = (status = 0) => ({ status, stdout: JSON.stringify(clean) });
function fixture(fn) {
  const cwd = mkdtempSync(join(tmpdir(), 'oajs-scaffold-audit-'));
  try {
    writeFileSync(join(cwd, 'package.json'), '{}');
    writeFileSync(join(cwd, 'pnpm-lock.yaml'), 'lockfileVersion: 9.0\n');
    writeFileSync(join(cwd, 'pnpm-workspace.yaml'), 'packages: []\n');
    fn(cwd);
  } finally { rmSync(cwd, { recursive: true, force: true }); }
}

test('audits both scopes in the generated workspace with bounded execution', () => fixture(cwd => {
  const scopes = [];
  const outcomes = auditScaffold(cwd, (command, args, options) => {
    assert.equal(command, 'pnpm');
    assert.equal(options.cwd, cwd);
    assert.equal(options.timeout, 120_000);
    assert.equal(options.maxBuffer, 32 * 1024 * 1024);
    assert.deepEqual(args, ['audit', args[1], '--json', '--registry=https://registry.npmjs.org']);
    scopes.push(args[1]);
    return response();
  });
  assert.deepEqual(scopes, ['--prod', '--dev']);
  assert.ok(outcomes.every(item => item.status === 'clean'));
}));

test('missing, empty or linked workspace markers fail without spawning pnpm', () => fixture(cwd => {
  const run = () => { assert.fail('must not spawn'); };
  const path = join(cwd, 'pnpm-lock.yaml');
  rmSync(path);
  assert.throws(() => auditScaffold(cwd, run), /Invalid scaffold audit workspace/);
  writeFileSync(path, '');
  assert.throws(() => auditScaffold(cwd, run), /Invalid scaffold audit workspace/);
  rmSync(path);
  symlinkSync(join(cwd, 'package.json'), path);
  assert.throws(() => auditScaffold(cwd, run), /Invalid scaffold audit workspace/);
}));

test('a nonzero exit in either scope cannot pass and the other scope is attempted', () => fixture(cwd => {
  for (const bad of ['--prod', '--dev']) {
    const calls = [];
    const outcomes = auditScaffold(cwd, (_command, args) => { calls.push(args[1]); return response(args[1] === bad ? 1 : 0); });
    assert.deepEqual(calls, ['--prod', '--dev']);
    assert.equal(outcomes.filter(item => item.status !== 'clean').length, 1);
  }
}));

test('spawn and malformed response failures remain redacted and fail closed', () => fixture(cwd => {
  const outcomes = auditScaffold(cwd, (_command, args) => args[1] === '--prod' ? { error: Error('private details') } : { status: 0, stdout: 'private details' });
  assert.ok(outcomes.every(item => item.status === 'unavailable'));
  assert.doesNotMatch(JSON.stringify(outcomes), /private details/);
}));
