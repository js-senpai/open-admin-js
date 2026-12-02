import { gunzipSync } from 'node:zlib';
import { assertNoRecognizableSecrets, assertPublicMemberPath } from './archive-secrets.mjs';

const BLOCK = 512;
const MAX_EXPANDED = 128 * 1024 * 1024;
const zero = bytes => bytes.every(byte => byte === 0);
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
function field(bytes) {
  const end = bytes.indexOf(0);
  if (end !== -1 && !zero(bytes.subarray(end))) throw Error('Invalid tar field');
  return bytes.subarray(0, end === -1 ? bytes.length : end).toString('latin1');
}
function octal(bytes) {
  const value = bytes.toString('latin1').replace(/[\x00 ]+$/, '').trimStart();
  if (!/^[0-7]+$/.test(value)) throw Error('Invalid tar number');
  return Number.parseInt(value, 8);
}
function safeMember(path, name) {
  const parts = path.split('/');
  if (parts[0] !== 'package' || parts.some(part => !/^[A-Za-z0-9_@+-][A-Za-z0-9_@+.-]*$/.test(part) || part.endsWith('.') || /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(part))) return false;
  if (parts.length === 2) return ['package.json', 'LICENSE'].includes(parts[1]);
  return parts[1] === 'dist' || (name === '@openadminjs/prisma' && parts[1] === 'schema');
}
function verifyMetadata(bytes, name, entry) {
  if (bytes.length > 1024 * 1024) throw Error('Runtime package metadata too large');
  const pkg = JSON.parse(bytes.toString('utf8'));
  if (!record(pkg) || pkg.name !== name || pkg.version !== entry.version || !record(pkg.dependencies) || Object.keys(pkg.dependencies).length !== Object.keys(entry.dependencies).length || !Object.entries(entry.dependencies).every(([key, value]) => Object.hasOwn(pkg.dependencies, key) && pkg.dependencies[key] === value) || Object.hasOwn(pkg, 'scripts') || Object.hasOwn(pkg, 'bundledDependencies') || Object.hasOwn(pkg, 'bundleDependencies')) throw Error('Runtime package metadata mismatch');
}

// The runtime packer emits regular USTAR files. Reject unsupported extensions
// rather than interpreting them differently from npm's extraction code.
export function inspectRuntimeArchive(compressed, name, entry) {
  const bytes = gunzipSync(compressed, { maxOutputLength: MAX_EXPANDED });
  assertNoRecognizableSecrets(bytes);
  if (bytes.length % BLOCK !== 0) throw Error('Invalid tar length');
  const files = new Set();
  const parents = new Set();
  let offset = 0;
  let metadata = false;
  let dist = false;
  while (offset + BLOCK <= bytes.length) {
    const header = bytes.subarray(offset, offset + BLOCK);
    if (zero(header)) {
      if (bytes.length - offset < 2 * BLOCK || !zero(bytes.subarray(offset)) || !metadata || !dist) throw Error('Incomplete runtime archive');
      return;
    }
    if (files.size >= 20000 || header.subarray(257, 265).toString('latin1') !== 'ustar\x0000' || ![0, 48].includes(header[156]) || !zero(header.subarray(157, 257))) throw Error('Unsupported runtime tar member');
    let checksum = 0;
    for (let i = 0; i < BLOCK; i++) checksum += i >= 148 && i < 156 ? 32 : header[i];
    if (checksum !== octal(header.subarray(148, 156))) throw Error('Invalid tar checksum');
    const prefix = field(header.subarray(345, 500));
    const path = (prefix ? prefix + '/' : '') + field(header.subarray(0, 100));
    assertPublicMemberPath(path);
    const key = path.toLowerCase();
    if (!safeMember(path, name) || files.has(key) || parents.has(key)) throw Error('Invalid or duplicate runtime tar member');
    const segments = key.split('/');
    for (let i = 1; i < segments.length; i++) {
      const parent = segments.slice(0, i).join('/');
      if (files.has(parent)) throw Error('Conflicting runtime tar member');
      parents.add(parent);
    }
    files.add(key);
    const size = octal(header.subarray(124, 136));
    const start = offset + BLOCK;
    offset = start + Math.ceil(size / BLOCK) * BLOCK;
    if (!Number.isSafeInteger(offset) || offset > bytes.length) throw Error('Truncated tar member');
    if (path === 'package/package.json') {
      verifyMetadata(bytes.subarray(start, start + size), name, entry);
      metadata = true;
    }
    if (path.startsWith('package/dist/')) dist = true;
  }
  throw Error('Missing tar end marker');
}
