import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeAudit } from './audit-summary.mjs';
const counts = { info: 0, low: 0, moderate: 0, high: 0, critical: 0 };
const report = (extra = {}, advisories = {}) => ({ metadata: { vulnerabilities: { ...counts, ...extra } }, advisories });
test('clean audit requires zero findings and successful command', () => {
  assert.equal(summarizeAudit(report(), 0).status, 'clean');
  assert.equal(summarizeAudit(report(), 1).status, 'not-clean');
});
test('registry failure and malformed output are unavailable', () => {
  for (const value of [undefined, {}, { ...report(), error: {} }, report({ high: -1 })]) assert.equal(summarizeAudit(value, 1).status, 'unavailable');
});
test('findings are not hidden by a zero exit code', () => {
  assert.equal(summarizeAudit(report({ critical: 1 }), 0).status, 'not-clean');
  assert.equal(summarizeAudit(report({}, { a: { module_name: 'next' } }), 0).status, 'not-clean');
});
test('summary omits raw advisory content and unsafe package names', () => {
  const summary = summarizeAudit(report({ high: 3 }, { a: { module_name: 'next', title: 'secret' }, b: { module_name: 'next' }, c: { module_name: 'bad\n::error::' } }), 1);
  assert.deepEqual(summary.packages, ['next']);
  assert.equal(summary.uniqueAdvisories, 3);
  assert.equal(summary.counts.high, 3);
  assert.ok(!JSON.stringify(summary).includes('secret'));
});
