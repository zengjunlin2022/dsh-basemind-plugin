import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { createBinaryDiscovery, resolveDshHome, canonicalizePath, MANAGED_CACHE_SEGMENTS } from '../lib/binary/discovery.js';
import { parseBasemindVersion } from '../lib/binary/probe.js';

/** A successful probe result shaped like the real one. */
function probed(version) {
  const parsed = parseBasemindVersion('basemind ' + version);
  return { ok: true, raw: 'basemind ' + version, parsed, version };
}

/** A failed probe result. */
function probeFailed(reason, raw) {
  return raw === undefined ? { ok: false, reason } : { ok: false, reason, raw };
}

function missing(command) {
  const error = new Error("'" + command + "' was not found");
  error.code = 'ENOENT';
  return error;
}

function createLogger() {
  const warnings = [];
  return {
    warnings,
    warn(message) {
      warnings.push(String(message));
    },
    info() {},
    debug() {},
  };
}

/**
 * Build one discovery with every seam injected.
 *
 * `resolve` maps a command to an absolute path, to an Error, or is absent
 * (unresolvable). `probe` maps an absolute exe path to a probe result.
 */
async function setup(t, spec = {}) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-bm-discovery-'));
  t.after(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const dshHome = spec.dshHome ?? path.join(dir, 'dsh-home');
  const calls = { resolve: [], probe: [], canonicalize: [] };
  const logger = spec.logger ?? createLogger();

  const resolveMap = { ...(spec.resolve ?? {}) };
  const ctx = {
    subprocess: {
      async resolveExecutable(command) {
        calls.resolve.push(command);
        const value = Object.hasOwn(resolveMap, command) ? resolveMap[command] : undefined;
        if (value === undefined) throw missing(command);
        if (value instanceof Error) throw value;
        return value;
      },
    },
    workingDirectory: { defaultDirectory: dir },
  };

  const rules = spec.probe ?? {};
  const probeFn = async (options) => {
    calls.probe.push(options.exe);
    const hit = Object.hasOwn(rules, options.exe) ? rules[options.exe] : probeFailed('missing');
    return typeof hit === 'function' ? hit(options) : hit;
  };

  const canonicalize = async (filePath) => {
    calls.canonicalize.push(filePath);
    if (typeof spec.canonicalize === 'function') return spec.canonicalize(filePath);
    // Identity: the tests drive synthetic POSIX paths on every host OS, so the
    // realpath seam is exercised only where a test asks for it.
    return filePath;
  };

  const discovery = createBinaryDiscovery({
    ctx,
    config: spec.config ?? {},
    logger,
    dshHome,
    env: spec.env ?? {},
    platform: spec.platform ?? 'linux',
    probe: probeFn,
    canonicalize,
    probeCache: spec.probeCache,
    stat: spec.stat,
  });

  t.after(async () => {
    await discovery.dispose();
  });

  return { discovery, calls, logger, dir, dshHome };
}

test('the default command basemind is resolved through PATH when nothing is explicit', async (t) => {
  const { discovery, calls } = await setup(t, {
    resolve: { basemind: '/opt/basemind/basemind' },
    probe: { '/opt/basemind/basemind': probed('0.34.0') },
  });
  const selection = await discovery.select('/repo');
  assert.equal(selection.ok, true);
  assert.equal(selection.source, 'path');
  assert.equal(selection.path, '/opt/basemind/basemind');
  assert.equal(selection.version, '0.34.0');
  assert.deepEqual(calls.resolve, ['basemind']);
});

test('an explicit command wins over BASEMIND_BIN', async (t) => {
  const { discovery, calls } = await setup(t, {
    config: { command: '/opt/explicit/basemind', commandExplicit: true },
    env: { BASEMIND_BIN: '/opt/env/basemind' },
    resolve: { '/opt/explicit/basemind': '/opt/explicit/basemind' },
    probe: { '/opt/explicit/basemind': probed('0.34.0') },
  });
  const selection = await discovery.select('/repo');
  assert.equal(selection.source, 'command');
  assert.equal(selection.path, '/opt/explicit/basemind');
  assert.deepEqual(calls.resolve, ['/opt/explicit/basemind']);
});

test('BASEMIND_BIN wins over PATH when no explicit command was set', async (t) => {
  const { discovery, calls } = await setup(t, {
    config: { command: 'basemind', commandExplicit: false },
    env: { BASEMIND_BIN: '/opt/env/basemind' },
    resolve: { '/opt/env/basemind': '/opt/env/basemind', basemind: '/usr/bin/basemind' },
    probe: { '/opt/env/basemind': probed('0.34.0') },
  });
  const selection = await discovery.select('/repo');
  assert.equal(selection.source, 'env');
  assert.equal(selection.path, '/opt/env/basemind');
  assert.deepEqual(calls.resolve, ['/opt/env/basemind']);
});

test('an explicit command that cannot be resolved fails without falling back', async (t) => {
  const { discovery, calls } = await setup(t, {
    config: { command: '/nope/basemind', commandExplicit: true },
    env: { BASEMIND_BIN: '/opt/env/basemind' },
    resolve: { '/opt/env/basemind': '/opt/env/basemind', basemind: '/usr/bin/basemind' },
  });
  const selection = await discovery.select('/repo');
  assert.equal(selection.ok, false);
  assert.equal(selection.source, 'command');
  assert.match(selection.reason, /could not be resolved/);
  assert.deepEqual(calls.resolve, ['/nope/basemind'], 'no BASEMIND_BIN or PATH fallback is attempted');
});

test('an explicit BASEMIND_BIN that cannot be resolved fails without falling back to PATH', async (t) => {
  const { discovery, calls } = await setup(t, {
    config: { command: 'basemind', commandExplicit: false },
    env: { BASEMIND_BIN: '/nope/basemind' },
    resolve: { basemind: '/usr/bin/basemind' },
  });
  const selection = await discovery.select('/repo');
  assert.equal(selection.ok, false);
  assert.equal(selection.source, 'env');
  assert.deepEqual(calls.resolve, ['/nope/basemind']);
});

test('a missing PATH binary is reported, never provisioned', async (t) => {
  const { discovery, calls } = await setup(t, {
    config: { command: 'basemind' },
    resolve: {},
  });
  const selection = await discovery.select('/repo');
  assert.equal(selection.ok, false);
  assert.equal(selection.source, 'path');
  assert.match(selection.reason, /not found|resolved/i);
  assert.equal(selection.hint, 'install');
  assert.deepEqual(calls.resolve, ['basemind']);
  assert.deepEqual(calls.probe, [], 'nothing is probed when the executable does not resolve');
});

test('an unparsable --version output is reported and never accepted', async (t) => {
  const { discovery } = await setup(t, {
    resolve: { basemind: '/opt/basemind/basemind' },
    probe: { '/opt/basemind/basemind': probeFailed('unparsable', 'hello world') },
  });
  const selection = await discovery.select('/repo');
  assert.equal(selection.ok, false);
  assert.match(selection.reason, /unparsable/);
  assert.equal(selection.path, '/opt/basemind/basemind');
});

test('a major that no human approved is blocked before any relay can start', async (t) => {
  const { discovery } = await setup(t, {
    config: { approvedMajor: 0 },
    resolve: { basemind: '/opt/basemind/basemind' },
    probe: { '/opt/basemind/basemind': probed('1.0.0') },
  });
  const selection = await discovery.select('/repo');
  assert.equal(selection.ok, false);
  assert.equal(selection.major, 1);
  assert.match(selection.reason, /not approved/);
  assert.equal(selection.hint, 'approve-major');
});

test('an approved major makes 1.x usable', async (t) => {
  const { discovery } = await setup(t, {
    config: { approvedMajor: 1 },
    resolve: { basemind: '/opt/basemind/basemind' },
    probe: { '/opt/basemind/basemind': probed('1.2.3') },
  });
  const selection = await discovery.select('/repo');
  assert.equal(selection.ok, true);
  assert.equal(selection.major, 1);
});

test('a 0.x minor bump needs no confirmation', async (t) => {
  const { discovery } = await setup(t, {
    config: { approvedMajor: 0 },
    resolve: { basemind: '/opt/basemind/basemind' },
    probe: { '/opt/basemind/basemind': probed('0.35.0') },
  });
  assert.equal((await discovery.select('/repo')).ok, true);
});

test('one selection serves every later caller and probes the executable once', async (t) => {
  const { discovery, calls } = await setup(t, {
    resolve: { basemind: '/opt/basemind/basemind' },
    probe: { '/opt/basemind/basemind': probed('0.34.0') },
  });
  const [first, second, third] = await Promise.all([
    discovery.select('/a'),
    discovery.select('/b'),
    discovery.select('/c'),
  ]);
  assert.equal(first.path, '/opt/basemind/basemind');
  assert.equal(second.path, first.path);
  assert.equal(third.path, first.path);
  assert.deepEqual(calls.resolve, ['basemind'], 'concurrent callers share one resolution');
  assert.deepEqual(calls.probe, ['/opt/basemind/basemind'], 'concurrent callers share one probe');
  assert.equal(await discovery.select('/d'), first);
});

test('a stable failure is cached, so a broken binary is not respawned per call', async (t) => {
  const { discovery, calls } = await setup(t, {
    resolve: { basemind: '/opt/basemind/basemind' },
    probe: { '/opt/basemind/basemind': probeFailed('unparsable', 'hello world') },
  });
  const first = await discovery.select('/repo');
  const second = await discovery.select('/repo');
  assert.equal(first.ok, false);
  assert.equal(second.ok, false);
  assert.deepEqual(calls.probe, ['/opt/basemind/basemind']);
});

test('a transient probe failure is retried by the next select, not cached for the process', async (t) => {
  let attempts = 0;
  const { discovery } = await setup(t, {
    resolve: { basemind: '/opt/basemind/basemind' },
    probe: {
      '/opt/basemind/basemind': () => {
        attempts += 1;
        return attempts === 1 ? probeFailed('timeout') : probed('0.34.0');
      },
    },
  });
  const first = await discovery.select('/repo');
  assert.equal(first.ok, false);
  assert.match(first.reason, /timeout/);
  const second = await discovery.select('/repo');
  assert.equal(second.ok, true, 'the next select retries a transient failure');
  assert.equal(second.version, '0.34.0');
  assert.equal(attempts, 2);
});

test('a transient spawn failure is retried too', async (t) => {
  let attempts = 0;
  const { discovery } = await setup(t, {
    resolve: { basemind: '/opt/basemind/basemind' },
    probe: {
      '/opt/basemind/basemind': () => {
        attempts += 1;
        return attempts === 1 ? probeFailed('spawn-failed') : probed('0.34.0');
      },
    },
  });
  assert.equal((await discovery.select('/repo')).ok, false);
  assert.equal((await discovery.select('/repo')).ok, true);
});

test('ensureStatus reports the transient failure it just observed', async (t) => {
  const { discovery } = await setup(t, {
    resolve: { basemind: '/opt/basemind/basemind' },
    probe: { '/opt/basemind/basemind': probeFailed('timeout') },
  });
  const status = await discovery.ensureStatus();
  assert.equal(status.selected, false);
  assert.match(status.reason, /timeout/, 'the human command must keep the reason it just saw');
  assert.match(status.path, /basemind/, 'the probed executable is still named');
  // The transient failure is not cached: the next read probes again.
  assert.match((await discovery.ensureStatus()).reason, /timeout/);
});

test('ensureStatus still reports a stable failure', async (t) => {
  const { discovery } = await setup(t, {
    resolve: { basemind: '/opt/basemind/basemind' },
    probe: { '/opt/basemind/basemind': probeFailed('unparsable', 'hello') },
  });
  const status = await discovery.ensureStatus();
  assert.equal(status.selected, false);
  assert.match(status.reason, /unparsable/);
});

test('ensureStatus retries a failed selection so a fixed installation is picked up', async (t) => {
  let attempts = 0;
  const { discovery } = await setup(t, {
    resolve: { basemind: '/opt/basemind/basemind' },
    probe: {
      '/opt/basemind/basemind': () => {
        attempts += 1;
        return attempts === 1 ? probeFailed('timeout') : probed('0.34.0');
      },
    },
  });
  const failed = await discovery.ensureStatus();
  assert.equal(failed.selected, false);
  const recovered = await discovery.ensureStatus();
  assert.equal(recovered.selected, true, 'a human-initiated read re-detects after a failure');
  assert.equal(recovered.version, '0.34.0');
});

test('a binary inside the retired managed cache is refused with a migration hint', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-bm-oldcache-'));
  t.after(async () => {
    await rm(dir, { recursive: true, force: true });
  });
  const dshHome = path.join(dir, 'dsh-home');
  const managed = path.join(dshHome, ...MANAGED_CACHE_SEGMENTS, '0.34.0', 'windows-x64', 'basemind.exe');
  await mkdir(path.dirname(managed), { recursive: true });
  await writeFile(managed, 'stub');

  const { discovery, calls } = await setup(t, {
    dshHome,
    config: { command: managed, commandExplicit: true },
    platform: 'win32',
    resolve: { [managed]: managed },
  });
  const selection = await discovery.select('/repo');
  assert.equal(selection.ok, false);
  assert.match(selection.reason, /managed cache/i);
  assert.equal(selection.hint, 'migrate');
  assert.deepEqual(calls.probe, [], 'the retired tree is never executed');
});

test('a symlink into the retired managed cache cannot bypass the check', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-bm-oldlink-'));
  t.after(async () => {
    await rm(dir, { recursive: true, force: true });
  });
  const dshHome = path.join(dir, 'dsh-home');
  const managed = path.join(dshHome, ...MANAGED_CACHE_SEGMENTS, '0.34.0', 'linux-x64', 'basemind');
  await mkdir(path.dirname(managed), { recursive: true });
  await writeFile(managed, 'stub');
  const link = path.join(dir, 'basemind-link');
  try {
    await symlink(managed, link);
  } catch (error) {
    t.skip('symlinks are unavailable here: ' + error.message);
    return;
  }

  const { discovery } = await setup(t, {
    dshHome,
    config: { command: link, commandExplicit: true },
    resolve: { [link]: link },
    canonicalize: async (filePath) => path.resolve(filePath) === path.resolve(link) ? path.resolve(managed) : path.resolve(filePath),
  });
  const selection = await discovery.select('/repo');
  assert.equal(selection.ok, false);
  assert.match(selection.reason, /managed cache/i);
});

test('a DSH_HOME symlink cannot bypass the retired managed cache check', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-bm-homelink-'));
  t.after(async () => {
    await rm(dir, { recursive: true, force: true });
  });
  const realHome = path.join(dir, 'real-home');
  const linkedHome = path.join(dir, 'linked-home');
  const managed = path.join(realHome, ...MANAGED_CACHE_SEGMENTS, '0.34.0', 'linux-x64', 'basemind');
  await mkdir(path.dirname(managed), { recursive: true });
  await writeFile(managed, 'stub');
  try {
    // A Windows junction needs no elevation, so CI can run this instead of skipping.
    await symlink(realHome, linkedHome, process.platform === 'win32' ? 'junction' : 'dir');
  } catch (error) {
    t.skip('directory links are unavailable here: ' + error.message);
    return;
  }
  const viaLink = path.join(linkedHome, ...MANAGED_CACHE_SEGMENTS, '0.34.0', 'linux-x64', 'basemind');

  const { discovery, calls } = await setup(t, {
    dshHome: linkedHome,
    config: { command: viaLink, commandExplicit: true },
    resolve: { [viaLink]: viaLink },
    // The production resolution, not a stub: realpath must map the link to the real home.
    canonicalize: (filePath) => canonicalizePath(filePath),
  });
  const selection = await discovery.select('/repo');
  assert.equal(selection.ok, false, 'the canonical managed root is compared too');
  assert.match(selection.reason, /managed cache/i);
  assert.equal(selection.hint, 'migrate');
  assert.deepEqual(calls.probe, []);
});

test('an explicit .cmd launcher that cannot be wrapped reports the actionable reason', async (t) => {
  const { discovery } = await setup(t, {
    config: { command: 'C:/Program Files/basemind.cmd', commandExplicit: true },
    resolve: { 'C:/Program Files/basemind.cmd': 'C:/Program Files/basemind.cmd' },
    probe: {
      'C:/Program Files/basemind.cmd': probeFailed(
        'unexecutable',
        'BaseMind launcher token "C:/Program Files/basemind.cmd" contains characters that cannot pass through the cmd.exe wrapper',
      ),
    },
  });
  const selection = await discovery.select('/repo');
  assert.equal(selection.ok, false);
  assert.match(selection.reason, /cmd\.exe wrapper/, 'the underlying diagnostic must reach the operator');
});

test('an existing retired cache is inert: the PATH binary wins and nothing is written', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-bm-inert-'));
  t.after(async () => {
    await rm(dir, { recursive: true, force: true });
  });
  const dshHome = path.join(dir, 'dsh-home');
  const managed = path.join(dshHome, ...MANAGED_CACHE_SEGMENTS, '0.34.0', 'linux-x64', 'basemind');
  await mkdir(path.dirname(managed), { recursive: true });
  await writeFile(managed, 'stub');

  const { discovery, calls } = await setup(t, {
    dshHome,
    resolve: { basemind: '/usr/bin/basemind' },
    probe: { '/usr/bin/basemind': probed('0.34.0') },
  });
  const selection = await discovery.select('/repo');
  assert.equal(selection.ok, true);
  assert.equal(selection.path, '/usr/bin/basemind');
  assert.deepEqual(calls.probe, ['/usr/bin/basemind']);
  assert.deepEqual(calls.resolve, ['basemind']);
  assert.equal(existsSync(path.join(dshHome, 'cache', 'dsh-basemind-plugin', 'download')), false);
});

test('status() is the bounded snapshot the CLI, Dashboard and command read', async (t) => {
  const { discovery } = await setup(t, {
    config: { approvedMajor: 0 },
    resolve: { basemind: '/opt/basemind/basemind' },
    probe: { '/opt/basemind/basemind': probed('0.34.0') },
  });
  assert.equal((await discovery.status()).selected, false);
  await discovery.select('/repo');
  const status = await discovery.status();
  assert.equal(status.selected, true);
  assert.equal(status.path, '/opt/basemind/basemind');
  assert.equal(status.version, '0.34.0');
  assert.equal(status.major, 0);
  assert.equal(status.approvedMajor, 0);
  assert.equal(status.source, 'path');
});

test('dispose() releases the selection and refuses later work', async (t) => {
  const { discovery } = await setup(t, {
    resolve: { basemind: '/opt/basemind/basemind' },
    probe: { '/opt/basemind/basemind': probed('0.34.0') },
  });
  assert.equal((await discovery.select('/repo')).ok, true);
  await discovery.dispose();
  const after = await discovery.select('/repo');
  assert.equal(after.ok, false);
  assert.match(after.reason, /disposed/);
});

test('resolveDshHome honours DSH_HOME and falls back to ~/.dsh', () => {
  assert.equal(resolveDshHome({ DSH_HOME: '/custom/home' }, () => '/home/user'), '/custom/home');
  assert.equal(resolveDshHome({}, () => '/home/user'), path.join('/home/user', '.dsh'));
  assert.equal(resolveDshHome({ DSH_HOME: '   ' }, () => '/home/user'), path.join('/home/user', '.dsh'));
});
