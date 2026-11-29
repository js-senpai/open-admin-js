import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
import { inspectRuntimeArchive } from './runtime-members.mjs';

export const runtimeNames = Object.freeze(['resource','core','auth','permissions','plugin-sdk','storage','queue','notifications','mail','payments','nest','admin-client','prisma'].map(n => '@openadminjs/' + n));
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
function readRegular(path, maxBytes) {
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.size > maxBytes) throw Error('Invalid artifact file');
  return readFileSync(path);
}
export function verifyRuntimeArtifacts(directory) {
  const dir = resolve(directory);
  const manifest = JSON.parse(readRegular(join(dir, 'runtime-manifest.json'), 1024 * 1024).toString('utf8'));
  if (!isRecord(manifest) || Object.keys(manifest).length !== runtimeNames.length || !runtimeNames.every(n => Object.hasOwn(manifest, n))) throw Error('Unexpected runtime manifest package set');
  const files = new Map();
  for (const name of runtimeNames) {
    const entry = manifest[name];
    if (!isRecord(entry) || typeof entry.version !== 'string' || !/^\d+\.\d+\.\d+(?:-[a-z0-9.-]+)?$/.test(entry.version) || entry.archive !== name.slice(1).replace('/', '-') + '-' + entry.version + '.tgz' || typeof entry.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(entry.sha256) || !isRecord(entry.dependencies) || !Object.values(entry.dependencies).every(v => typeof v === 'string' && v.length > 0)) throw Error('Invalid runtime manifest entry: ' + name);
    const path = join(dir, entry.archive);
    const bytes = readRegular(path, 128 * 1024 * 1024);
    if (createHash('sha256').update(bytes).digest('hex') !== entry.sha256) throw Error('Runtime checksum mismatch: ' + name);
    inspectRuntimeArchive(bytes, name, entry);
    files.set(name, { path, integrity: 'sha512-' + createHash('sha512').update(bytes).digest('base64') });
  }
  const expected = new Set(runtimeNames.map(n => manifest[n].archive));
  const actual = readdirSync(dir).filter(n => /\.tgz$/i.test(n));
  if (actual.length !== expected.size || actual.some(n => !expected.has(n))) throw Error('Unexpected runtime archive set');
  return { manifest, files };
}
