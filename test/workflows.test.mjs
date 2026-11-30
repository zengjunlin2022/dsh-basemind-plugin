import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { UPSTREAM } from '../lib/upstream.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WORKFLOWS = Object.freeze(['ci.yml', 'compat.yml', 'release.yml']);

/** Read one committed workflow. */
function workflow(name) {
  return readFileSync(path.join(ROOT, '.github', 'workflows', name), 'utf8');
}

test('no workflow hardcodes the BaseMind version or tag', () => {
  for (const name of WORKFLOWS) {
    const text = workflow(name);
    assert.equal(text.includes(UPSTREAM.version), false, `${name} must read the version from lib/upstream.js instead of hardcoding it`);
    assert.equal(text.includes(UPSTREAM.tag), false, `${name} must not hardcode the release tag`);
  }
});

test('the ordinary CI keeps the single source of truth for running the suite', () => {
  const text = workflow('ci.yml');
  assert.match(text, /npm test --/, 'ci.yml runs npm test with extra reporters instead of duplicating its arguments');
  assert.doesNotMatch(text, /BASEMIND_REQUIRE_INTEGRATION/, 'the external-binary gate stays out of the ordinary CI');
});

test('no workflow keeps a retired managed-install or skills-sync step', () => {
  for (const name of WORKFLOWS) {
    const text = workflow(name);
    assert.doesNotMatch(text, /managed-binary\.yml/, `${name} must not reference the retired managed workflow`);
    assert.doesNotMatch(text, /check:skills|sync:skills/, `${name} must not run the retired skills sync`);
  }
});

test('the compatibility workflow still proves the real external binary', () => {
  const text = workflow('compat.yml');
  assert.match(text, /BASEMIND_REQUIRE_INTEGRATION: '1'/, 'a skip must fail that workflow, not pass it');
  assert.doesNotMatch(text, /os: ubuntu-24\.04-arm/, 'an unconfirmed runner label is not queued unconditionally');
});

test('the release workflow no longer gates on a managed install', () => {
  const text = workflow('release.yml');
  assert.doesNotMatch(text, /managed-gate/, 'publishing no longer waits on a downloader gate');
  assert.match(text, /npm publish/, 'the release still publishes');
});
