import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { summarizeAudit } from './audit-summary.mjs';

export function auditRelease(run = scope => spawnSync('pnpm', ['audit', `--${scope}`, '--json'], {
  encoding: 'utf8', timeout: 120_000, maxBuffer: 32 * 1024 * 1024,
  stdio: ['ignore', 'pipe', 'pipe'],
})) {
  return ['prod', 'dev'].map(scope => {
    try {
      const result = run(scope);
      if (!result || result.error || result.signal || !Number.isInteger(result.status)) throw new Error();
      const { status, exitCode, counts, uniqueAdvisories } = summarizeAudit(JSON.parse(result.stdout), result.status);
      return { scope, status, exitCode, counts, uniqueAdvisories };
    } catch {
      return { scope, status: 'unavailable' };
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const outcomes = auditRelease();
  for (const outcome of outcomes) console.log(JSON.stringify(outcome));
  if (!outcomes.every(item => item.status === 'clean')) process.exitCode = 1;
}
