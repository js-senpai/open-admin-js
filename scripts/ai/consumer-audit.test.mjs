import assert from 'node:assert/strict';
import { test } from 'node:test';
import { auditConsumer, summarizeNpmAudit } from './consumer-audit.mjs';

const clean = () => ({ auditReportVersion: 2, vulnerabilities: {}, metadata: { vulnerabilities: { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 } } });
const response = (report = clean(), status = 0) => ({ status, stdout: JSON.stringify(report) });

test('accepts only clean npm v2 report and successful exit', () => {
  assert.equal(summarizeNpmAudit(clean(), 0).status, 'clean');
  assert.equal(summarizeNpmAudit(clean(), 1).status, 'not-clean');
});
test('findings fail even when npm returns zero', () => {
  const report = clean();
  report.metadata.vulnerabilities.high = 1;
  report.metadata.vulnerabilities.total = 1;
  report.vulnerabilities.example = { severity: 'high', via: ['private-details'] };
  assert.equal(summarizeNpmAudit(report, 0).status, 'not-clean');
  assert.doesNotMatch(JSON.stringify(summarizeNpmAudit(report, 0)), /example|private-details/);
});
test('rejects inconsistent and malformed reports', () => {
  for (const report of [null, {}, { ...clean(), error: {} }, { ...clean(), auditReportVersion: 1 }, { ...clean(), vulnerabilities: [] }, { ...clean(), vulnerabilities: { unexpected: {} } }, { ...clean(), metadata: { vulnerabilities: { ...clean().metadata.vulnerabilities, total: 1 } } }, { ...clean(), metadata: { vulnerabilities: { ...clean().metadata.vulnerabilities, info: -1 } } }]) {
    assert.equal(summarizeNpmAudit(report, 0).status, 'unavailable');
  }
});
test('audit runs in supplied consumer directory with explicit public registry and lockfile-only mode', () => {
  const summary = auditConsumer('/fixture', (command, args, options) => {
    assert.equal(command, 'npm');
    assert.deepEqual(args, ['audit', '--omit=dev', '--package-lock-only', '--json', '--registry=https://registry.npmjs.org']);
    assert.equal(options.cwd, '/fixture');
    assert.equal(options.timeout, 120_000);
    assert.equal(options.maxBuffer, 32 * 1024 * 1024);
    return response();
  });
  assert.equal(summary.status, 'clean');
});
test('timeout, missing tool, invalid output and thrown errors fail closed without raw data', () => {
  for (const run of [() => ({ status: null, signal: 'SIGTERM' }), () => ({ status: 0, error: new Error('private-details') }), () => ({ status: 0, stdout: 'private-details' }), () => { throw Error('private-details'); }, () => undefined]) {
    const summary = auditConsumer('/fixture', run);
    assert.equal(summary.status, 'unavailable');
    assert.doesNotMatch(JSON.stringify(summary), /private-details|SIGTERM/);
  }
});
