import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const rules = [
  ['private-key', /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/],
  ['github-token', /(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})/],
  ['aws-access-key', /(?:AKIA|ASIA)[A-Z0-9]{16}/],
  ['stripe-live-key', /[sr]k_live_[A-Za-z0-9]{16,}/],
  ['npm-token', /npm_[A-Za-z0-9]{30,}/],
];
const oid = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
const MiB = 1024 * 1024;

// Inspect reachable Git objects, not working-tree files or human-formatted diffs.
// Never emit object contents, paths, commit messages or Git stderr.
export function scanHistory(cwd, { maxObjects = 100000, maxObjectBytes = 16 * MiB, maxTotalBytes = 512 * MiB } = {}) {
  const deadline = Date.now() + 120000;
  const git = (args, input, maxBuffer = 16 * MiB) => {
    const timeout = deadline - Date.now();
    if (timeout <= 0) throw Error('History scan time limit');
    return execFileSync('git', args, { cwd, input, maxBuffer, timeout, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, GIT_NO_REPLACE_OBJECTS: '1', GIT_NO_LAZY_FETCH: '1' } });
  };
  if (git(['rev-parse', '--is-shallow-repository']).toString().trim() !== 'false') throw Error('Cannot scan shallow history');
  const ids = git(['rev-list', '--objects', '--no-object-names', 'HEAD', '--all']).toString().trim().split('\n');
  const unique = [...new Set(ids)];
  if (unique.length > maxObjects || unique.some(id => !oid.test(id))) throw Error('History object enumeration limit or invalid object');
  const listing = git(['cat-file', '--batch-check=%(objectname) %(objecttype) %(objectsize)'], unique.join('\n') + '\n').toString().trim().split('\n');
  if (listing.length !== unique.length) throw Error('Incomplete object metadata');
  let total = 0;
  const objects = listing.map((line, i) => {
    const [id, type, sizeText, extra] = line.split(' ');
    const size = Number(sizeText);
    if (extra !== undefined || id !== unique[i] || !['blob', 'commit', 'tag', 'tree'].includes(type) || !/^\d+$/.test(sizeText) || !Number.isSafeInteger(size) || size > maxObjectBytes) throw Error('History object limit or missing object');
    total += size;
    if (total > maxTotalBytes) throw Error('History byte limit');
    return { id, type, size };
  });
  const findings = [];
  for (let i = 0; i < objects.length;) {
    const batch = [];
    let bytes = 0;
    while (i < objects.length && (batch.length === 0 || (batch.length < 512 && bytes + objects[i].size <= 8 * MiB))) {
      const obj = objects[i++]; batch.push(obj); bytes += obj.size;
    }
    const data = git(['cat-file', '--batch'], batch.map(x => x.id).join('\n') + '\n', bytes + batch.length * 128 + 1024);
    let pos = 0;
    for (const obj of batch) {
      const end = data.indexOf(10, pos);
      if (end < 0 || data.subarray(pos, end).toString() !== `${obj.id} ${obj.type} ${obj.size}`) throw Error('Unexpected object header');
      const start = end + 1;
      pos = start + obj.size;
      if (data[pos++] !== 10) throw Error('Incomplete object data');
      const content = data.subarray(start, start + obj.size).toString('latin1');
      for (const [rule, pattern] of rules) if (pattern.test(content)) findings.push({ rule, id: obj.id, type: obj.type });
    }
    if (pos !== data.length) throw Error('Unexpected object data');
  }
  return { objects: objects.length, blobs: objects.filter(x => x.type === 'blob').length, findings };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const result = scanHistory(process.cwd());
    console.log(JSON.stringify(result));
    process.exitCode = result.findings.length ? 1 : 0;
  } catch {
    console.error('History scan incomplete: inspect Git availability, full history and scan limits privately.');
    process.exitCode = 2;
  }
}
