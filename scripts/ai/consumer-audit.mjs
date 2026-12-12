import { spawnSync } from 'node:child_process';

const levels = ['info', 'low', 'moderate', 'high', 'critical'];
const unavailable = () => ({ status: 'unavailable' });
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function summarizeNpmAudit(report, exitCode) {
  const counts = report?.metadata?.vulnerabilities;
  if (!Number.isInteger(exitCode) || report?.auditReportVersion !== 2 || report.error || !isRecord(report.vulnerabilities) || !isRecord(counts) || ![...levels, 'total'].every(level => Number.isSafeInteger(counts[level]) && counts[level] >= 0)) return unavailable();
  const total = levels.reduce((sum, level) => sum + counts[level], 0);
  if (!Number.isSafeInteger(total) || total !== counts.total || total !== Object.keys(report.vulnerabilities).length) return unavailable();
  return { status: exitCode === 0 && total === 0 ? 'clean' : 'not-clean', exitCode, counts: Object.fromEntries([...levels, 'total'].map(level => [level, counts[level]])) };
}

export function auditConsumer(cwd, run = spawnSync) {
  try {
    const result = run('npm', ['audit', '--omit=dev', '--package-lock-only', '--json', '--registry=https://registry.npmjs.org'], {
      cwd, encoding: 'utf8', timeout: 120_000, maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
    });
    if (!result || result.error || result.signal || !Number.isInteger(result.status)) return unavailable();
    return summarizeNpmAudit(JSON.parse(result.stdout), result.status);
  } catch { return unavailable(); }
}

export function requireCleanConsumerAudit(cwd) {
  const summary = auditConsumer(cwd);
  console.log(JSON.stringify(summary));
  if (summary.status !== 'clean') throw new Error('Consumer dependency audit did not pass');
}
