import { spawnSync } from 'node:child_process';
import { lstatSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { auditRelease } from './release-audit.mjs';

export function auditScaffold(directory, run = spawnSync) {
  let cwd;
  try {
    if (typeof directory !== 'string' || !directory.trim()) throw new Error();
    cwd = resolve(directory);
    if (!lstatSync(cwd).isDirectory()) throw new Error();
    for (const name of ['package.json', 'pnpm-workspace.yaml', 'pnpm-lock.yaml']) {
      const stat = lstatSync(join(cwd, name));
      if (!stat.isFile() || stat.size === 0) throw new Error();
    }
  } catch { throw new Error('Invalid scaffold audit workspace'); }
  return auditRelease(scope => run('pnpm', ['audit', `--${scope}`, '--json', '--registry=https://registry.npmjs.org'], {
    cwd, encoding: 'utf8', timeout: 120_000, maxBuffer: 32 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const outcomes = auditScaffold(process.argv[2]);
    for (const outcome of outcomes) console.log(JSON.stringify(outcome));
    if (!outcomes.every(item => item.status === 'clean')) process.exitCode = 1;
  } catch {
    console.error('Invalid scaffold audit workspace');
    process.exitCode = 1;
  }
}
