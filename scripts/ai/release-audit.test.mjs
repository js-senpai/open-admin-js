import assert from 'node:assert/strict';
import { test } from 'node:test';
import { auditRelease } from './release-audit.mjs';

const clean = { metadata: { vulnerabilities: { info: 0, low: 0, moderate: 0, high: 0, critical: 0 } }, advisories: {} };
const result = (report = clean, status = 0) => ({ status, stdout: JSON.stringify(report) });

test('both scopes must be clean', () => {
  const calls = [];
  const outcomes = auditRelease(scope => { calls.push(scope); return result(); });
  assert.deepEqual(calls, ['prod', 'dev']);
  assert.equal(outcomes.every(item => item.status === 'clean'), true);
});

test('findings in either scope fail even with exit zero; both scopes run', () => {
  for (const bad of ['prod', 'dev']) {
    const calls = [];
    const outcomes = auditRelease(scope => {
      calls.push(scope);
      return scope === bad ? result({ ...clean, advisories: { 1: { module_name: 'example' } } }) : result();
    });
    assert.deepEqual(calls, ['prod', 'dev']);
    assert.equal(outcomes.find(item => item.scope === bad).status, 'not-clean');
  }
});

test('nonzero exit, malformed output, signal, spawn failure and missing counts fail closed', () => {
  for (const failure of [result(clean, 1), { status: 0, stdout: 'invalid' }, { status: null, signal: 'SIGTERM' }, { status: 0, error: new Error('private details') }, result({}), undefined]) {
    const outcomes = auditRelease(scope => scope === 'prod' ? failure : result());
    assert.notEqual(outcomes[0].status, 'clean');
    assert.equal(outcomes[1].status, 'clean');
    assert.doesNotMatch(JSON.stringify(outcomes), /private details|invalid|SIGTERM/);
  }
});

test('runner exception never skips the second scope or exposes details', () => {
  const outcomes = auditRelease(scope => { if (scope === 'prod') throw new Error('private details'); return result(); });
  assert.equal(outcomes[0].status, 'unavailable');
  assert.equal(outcomes[1].status, 'clean');
  assert.doesNotMatch(JSON.stringify(outcomes), /private details/);
});
