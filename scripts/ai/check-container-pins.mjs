import { readFileSync, readdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const pinned = /^[a-z0-9][a-z0-9._/:\-]*@sha256:[a-f0-9]{64}$/;
const matrixImage = '${{ matrix.image }}';
const clean = value => value.replace(/\s+#.*$/, '').trim().replace(/^(['"])(.*)\1$/, '$2');

// Scoped to the checked-in block YAML and shell command forms, not a general parser.
export function validateContainerPins(file, source) {
  const errors = [];
  const lines = source.split(/\r?\n/);
  const workflow = file.startsWith('.github/workflows/');
  const fail = i => errors.push(`${file}:${i + 1}: container image must use a full SHA-256 digest`);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith('#')) continue;
    if (/^image\s*:/.test(line)) {
      const value = clean(line.replace(/^image\s*:/, ''));
      if (!(workflow && file.endsWith('/ci.yml') && value === '') && !pinned.test(value)) fail(i);
    }
    if (file === 'Dockerfile' && /^FROM\s/i.test(line)) {
      const value = line.split(/\s+/)[1];
      if (value !== 'scratch' && !pinned.test(value)) fail(i);
    }
    if (workflow && /^docker run\s/.test(line)) {
      const start = i;
      let command = line;
      while (/\\$/.test(command) && i + 1 < lines.length) command = command.slice(0, -1) + lines[++i].trim();
      const value = clean(command);
      if (file.endsWith('/ci.yml') && value.endsWith(' ' + matrixImage)) continue;
      if (!pinned.test(value.split(/\s+/).at(-1))) fail(start);
    }
  }
  return errors;
}

export function validateRepository(root) {
  const dir = join(root, '.github', 'workflows');
  const files = ['Dockerfile', 'compose.yaml', 'compose.dev.yaml', ...readdirSync(dir).filter(x => /\.ya?ml$/.test(x)).map(x => `.github/workflows/${x}`)];
  return files.flatMap(file => validateContainerPins(file, readFileSync(join(root, file), 'utf8')));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const errors = validateRepository(process.cwd());
  if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; }
  else console.log('Container image digests checked');
}
