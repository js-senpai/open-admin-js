import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

export function summarizeAudit(report, exitCode) {
  const levels = ['info', 'low', 'moderate', 'high', 'critical'];
  const counts = report?.metadata?.vulnerabilities;
  if (!counts || !levels.every(level => Number.isSafeInteger(counts[level]) && counts[level] >= 0) || report.error || !report.advisories || typeof report.advisories !== 'object' || Array.isArray(report.advisories)) {
    return { status: 'unavailable', exitCode };
  }
  const advisories = Object.values(report.advisories);
  const findings = levels.reduce((sum, level) => sum + counts[level], 0);
  const packages = [...new Set(advisories.map(a => a?.module_name).filter(n => typeof n === 'string' && /^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/i.test(n)))].sort();
  return { status: exitCode === 0 && findings === 0 && advisories.length === 0 ? 'clean' : 'not-clean', exitCode, counts: Object.fromEntries(levels.map(level => [level, counts[level]])), uniqueAdvisories: advisories.length, packages };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const exitCode = Number(process.argv[3]);
  let report;
  try { report = JSON.parse(readFileSync(process.argv[2], 'utf8')); } catch { /* raw report is retained separately */ }
  const summary = summarizeAudit(report, exitCode);
  console.log(JSON.stringify(summary));
  if (summary.status !== 'clean') process.exitCode = 1;
}
