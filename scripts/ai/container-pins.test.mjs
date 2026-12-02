import test from 'node:test';
import assert from 'node:assert/strict';
import { validateContainerPins as check } from './check-container-pins.mjs';

const ci = '.github/workflows/ci.yml';
const image = 'postgres:16@sha256:' + 'a'.repeat(64);

test('accepts immutable compose and service images', () => {
  assert.deepEqual(check('compose.yaml', `  image: ${image}`), []);
  assert.deepEqual(check(ci, `  image: "${image}" # pinned`), []);
});
test('rejects mutable, malformed and expression image declarations', () => {
  for (const value of ['postgres:16', 'postgres@sha256:abc', '${{ env.IMAGE }}', '']) {
    assert.equal(check('compose.yaml', `  image: ${value}`).length, 1);
  }
});
test('accepts pinned base and scratch, rejects a mutable base', () => {
  assert.deepEqual(check('Dockerfile', `FROM ${image} AS build\nFROM scratch`), []);
  assert.equal(check('Dockerfile', 'FROM node:22-bookworm-slim AS build').length, 1);
});
test('checks direct and continued docker run commands', () => {
  assert.deepEqual(check(ci, `docker run -d ${image}`), []);
  assert.deepEqual(check(ci, 'docker run -d \\' + '\n  ' + image), []);
  assert.equal(check(ci, 'docker run -d \\' + '\n  postgres:16').length, 1);
});
test('permits only the existing CI matrix image indirection and empty SQLite field', () => {
  assert.deepEqual(check(ci, 'image: ""\ndocker run -d ${{ matrix.image }}'), []);
  assert.equal(check(ci, 'image: postgres:16').length, 1);
  assert.equal(check('.github/workflows/other.yml', 'docker run -d ${{ matrix.image }}').length, 1);
  assert.equal(check(ci, 'docker run -d ${{ env.IMAGE }}').length, 1);
});
test('ignores comments and accepts CRLF', () => {
  assert.deepEqual(check(ci, `# image: latest\r\nimage: ${image}\r\n`), []);
});
