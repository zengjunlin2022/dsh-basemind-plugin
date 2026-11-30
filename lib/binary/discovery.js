/**
 * Local BaseMind discovery.
 *
 * The plugin is an integration bridge, not an installer: it finds a BaseMind
 * executable that is already on this machine and never downloads, extracts,
 * verifies or updates one. The candidate order is fixed and explicit:
 *
 *   1. an explicitly configured `command`
 *   2. `BASEMIND_BIN`
 *   3. `basemind` on PATH
 *
 * An explicit value is authoritative: when it cannot be resolved or probed, the
 * selection fails instead of silently falling back to a different executable. The
 * choice is host-wide and made once, so the MCP relays, the CLI tool, the Dashboard
 * and `/basemind-status` all describe and run the same absolute path.
 *
 * The retired managed-binary cache is never traversed, executed or deleted. A path
 * that canonicalises into it is refused with a migration hint, so an old config
 * value cannot resurrect the old downloader.
 *
 * @module dsh-basemind-plugin/lib/binary/discovery
 */

import fsp from 'node:fs/promises';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { decideMajor, readApprovedMajor } from './gate.js';
import { createProbeCache, probeExecutable } from './probe.js';
import { scrubEnv } from '../executable.js';

/** Path segments of the retired managed-binary cache, below `$DSH_HOME`. */
export const MANAGED_CACHE_SEGMENTS = Object.freeze(['cache', 'dsh-basemind-plugin', 'managed-binaries']);

/** Where a found executable came from. */
export const SOURCES = Object.freeze({
  command: 'command',
  env: 'env',
  path: 'path',
});

/** Guidance codes the caller turns into human text. */
export const HINTS = Object.freeze({
  install: 'install',
  migrate: 'migrate',
  approveMajor: 'approve-major',
});

/**
 * Probe failures that describe the file itself. Everything else is treated as
 * transient, so a slow antivirus scan or a momentary spawn failure does not turn
 * into "BaseMind is unavailable until DSH restarts".
 */
const STABLE_PROBE_REASONS = new Set(['missing', 'unexecutable', 'unparsable']);

/** Resolve `$DSH_HOME`, with `~/.dsh` as the documented fallback. */
export function resolveDshHome(env = process.env, homedir = os.homedir) {
  const home = typeof homedir === 'function' ? homedir() : homedir;
  const configured = env !== null && typeof env === 'object' ? env.DSH_HOME : undefined;
  if (typeof configured === 'string' && configured.trim() !== '') return configured.trim();
  return path.join(String(home), '.dsh');
}

/** @param {unknown} error @returns {string} */
function message(error) {
  return error instanceof Error ? error.message : String(error);
}

/** Compare two paths the way the host filesystem does. */
function pathKey(filePath, platform) {
  const resolved = path.resolve(String(filePath));
  return platform === 'win32' ? resolved.toLowerCase() : resolved;
}

/** @returns {boolean} true when `target` is inside `root`. */
function isInside(target, root, platform) {
  const normalizedTarget = pathKey(target, platform);
  const normalizedRoot = pathKey(root, platform);
  return normalizedTarget === normalizedRoot || normalizedTarget.startsWith(normalizedRoot + path.sep);
}

/** The documented install page. */
export const INSTALL_URL = 'https://basemind.ai/start/introduction/';

/**
 * Resolve symlinks when the file exists; fall back to an absolute lexical path.
 * Exported so a test can exercise the production resolution instead of a stub.
 * @param {string} filePath
 * @returns {Promise<string>}
 */
export async function canonicalizePath(filePath) {
  try {
    return await fsp.realpath(filePath);
  } catch {
    return path.resolve(filePath);
  }
}

/**
 * Create the host-wide BaseMind discovery.
 *
 * Every seam is injectable so the decision logic can be exercised without a real
 * executable, a real network or the host filesystem.
 *
 * @param {{ ctx?: any, config?: Record<string, any>, logger?: any, dshHome?: string,
 *           env?: Record<string, string|undefined>, platform?: NodeJS.Platform|string,
 *           probe?: (options: object) => Promise<object>, canonicalize?: (filePath: string) => Promise<string>,
 *           probeCache?: any, stat?: (filePath: string) => { mtimeMs?: number, size?: number } }} [options]
 */
export function createBinaryDiscovery(options) {
  const input = options !== null && typeof options === 'object' ? options : {};
  const ctx = input.ctx;
  const config = input.config !== null && typeof input.config === 'object' ? input.config : {};
  const logger = input.logger;
  const platform = typeof input.platform === 'string' ? input.platform : process.platform;
  const env = input.env !== null && typeof input.env === 'object' ? input.env : process.env;
  const dshHome = typeof input.dshHome === 'string' && input.dshHome !== '' ? input.dshHome : resolveDshHome(env);
  const canonicalize = typeof input.canonicalize === 'function' ? input.canonicalize : canonicalizePath;
  const probeCache = input.probeCache ?? createProbeCache();
  const probe = typeof input.probe === 'function' ? input.probe : (probeOptions) => probeExecutable({ ...probeOptions, cache: probeCache, stat: input.stat, logger });

  const approvedMajor = readApprovedMajor(config.approvedMajor);
  const managedRoot = path.join(dshHome, ...MANAGED_CACHE_SEGMENTS);

  /** @type {{ ok: true }|{ ok: false }|undefined} */
  let selection;
  /** @type {Promise<object>|undefined} */
  let inFlight;
  let disposed = false;

  /** The one candidate this host will use, or why it picked it. */
  function candidate() {
    const explicitCommand = config.commandExplicit === true;
    if (explicitCommand) {
      return { source: SOURCES.command, value: typeof config.command === 'string' ? config.command : '', explicit: true };
    }
    const binOverride = typeof env.BASEMIND_BIN === 'string' ? env.BASEMIND_BIN.trim() : '';
    if (binOverride !== '') return { source: SOURCES.env, value: binOverride, explicit: true };
    const command = typeof config.command === 'string' && config.command !== '' ? config.command : 'basemind';
    return { source: SOURCES.path, value: command, explicit: false };
  }

  /** One failed selection with a diagnosable reason. */
  function failure(fields) {
    return { ok: false, ...fields };
  }

  /**
   * Resolve, probe and gate one candidate. Never throws.
   * @param {AbortSignal|undefined} signal
   */
  async function resolveOnce(signal) {
    const chosen = candidate();
    if (chosen.value === '') {
      return failure({
        source: chosen.source,
        stable: true,
        reason: 'the configured command is empty',
        hint: HINTS.install,
      });
    }

    let resolved;
    try {
      if (typeof ctx?.subprocess?.resolveExecutable !== 'function') {
        throw new Error('ctx.subprocess.resolveExecutable is unavailable');
      }
      // Resolve with the child's environment so a row-configured PATH is honoured,
      // exactly as the launch itself will use it.
      resolved = await ctx.subprocess.resolveExecutable(chosen.value, scrubEnv(process.env, config?.env), signal);
    } catch (error) {
      return failure({
        source: chosen.source,
        reason: 'the BaseMind executable "' + chosen.value + '" could not be resolved: ' + message(error),
        hint: HINTS.install,
      });
    }
    if (typeof resolved !== 'string' || resolved === '') {
      return failure({
        source: chosen.source,
        reason: 'the BaseMind executable "' + chosen.value + '" could not be resolved to a path',
        hint: HINTS.install,
      });
    }

    const canonical = await canonicalize(resolved);
    // Compare both the lexical and the real form of each side: a symlinked or
    // junctioned DSH_HOME would otherwise hide the retired tree from this check.
    const canonicalManagedRoot = await canonicalize(managedRoot);
    const inRetiredCache =
      isInside(canonical, managedRoot, platform) ||
      isInside(resolved, managedRoot, platform) ||
      isInside(canonical, canonicalManagedRoot, platform) ||
      isInside(resolved, canonicalManagedRoot, platform);
    if (inRetiredCache) {
      return failure({
        source: chosen.source,
        path: canonical,
        stable: true,
        reason:
          'the selected executable lives in the retired managed cache (' + managedRoot + '), ' +
          'which this plugin no longer creates or uses',
        hint: HINTS.migrate,
      });
    }

    const probed = await probe({ ctx, exe: canonical, platform, signal, timeoutMs: 5000, logger });
    if (probed?.ok !== true) {
      const detail = typeof probed?.raw === 'string' && probed.raw !== '' ? ': ' + probed.raw.slice(0, 200) : '';
      return failure({
        source: chosen.source,
        path: canonical,
        stable: STABLE_PROBE_REASONS.has(probed?.reason),
        reason: probed?.reason === 'unparsable'
          ? 'unparsable --version output from ' + canonical + detail
          : 'the --version probe of ' + canonical + ' failed (' + String(probed?.reason ?? 'unknown') + ')' + detail,
        hint: HINTS.install,
      });
    }

    const verdict = decideMajor({ parsed: probed.parsed, approvedMajor });
    if (verdict.allowed !== true) {
      return failure({
        source: chosen.source,
        path: canonical,
        version: probed.version,
        major: verdict.major,
        approvedMajor,
        stable: true,
        reason: verdict.reason,
        hint: HINTS.approveMajor,
      });
    }

    const chosenSelection = {
      ok: true,
      source: chosen.source,
      path: canonical,
      version: probed.version,
      major: verdict.major,
      approvedMajor,
      verified: true,
      compatible: true,
      reason: 'match',
    };
    logger?.info?.(
      '[dsh-basemind-plugin] BaseMind ' + String(probed.version) + ' selected from ' + chosen.source + ': ' + canonical,
    );
    return chosenSelection;
  }

  /**
   * Select the host's BaseMind executable.
   *
   * A successful selection and a stable failure (the file is missing, unparsable,
   * unexecutable, in the retired cache, or of an unapproved major) are cached for
   * the process. A transient failure — a `--version` timeout, an aborted probe, a
   * momentary spawn error, an unresolvable command — is returned but not cached, so
   * the next call retries it instead of leaving BaseMind disabled until a restart.
   * @param {string} [root] - diagnostics only: discovery is host-wide.
   * @param {AbortSignal} [signal]
   * @returns {Promise<object>}
   */
  async function select(root, signal) {
    if (disposed) return failure({ reason: 'the BaseMind discovery was disposed', hint: HINTS.install });
    if (selection !== undefined) return selection;
    if (inFlight !== undefined) return inFlight;

    const attempt = resolveOnce(signal)
      .catch((error) => failure({ reason: 'BaseMind discovery failed: ' + message(error), hint: HINTS.install }))
      .then((result) => {
        if (!disposed && (result.ok === true || result.stable === true)) selection = result;
        return result;
      })
      .finally(() => {
        if (inFlight === attempt) inFlight = undefined;
      });
    inFlight = attempt;
    return attempt;
  }

  /**
   * The bounded snapshot the CLI, Dashboard and `/basemind-status` read. Never
   * probes on its own: `ensureStatus()` exists for the first read.
   * @returns {Promise<object>}
   */
  async function status() {
    return snapshot();
  }

  function snapshot() {
    return snapshotOf(selection);
  }

  /**
   * Project one selection (or the absence of one) into the read-only snapshot.
   *
   * Taking the value as an argument matters for `ensureStatus()`: a transient
   * failure is deliberately not cached, so the snapshot must be built from the
   * result that was just observed or the human command would lose its reason.
   * @param {object|undefined} value
   */
  function snapshotOf(value) {
    const base = { approvedMajor };
    if (value === undefined) {
      return { ...base, selected: false, reason: 'no BaseMind executable has been selected yet' };
    }
    if (value.ok === true) {
      return {
        ...base,
        selected: true,
        ok: true,
        path: value.path,
        source: value.source,
        version: value.version,
        major: value.major,
        reason: 'match',
      };
    }
    return {
      ...base,
      selected: false,
      ok: false,
      path: value.path,
      source: value.source,
      version: value.version,
      major: value.major,
      reason: value.reason,
      hint: value.hint,
    };
  }

  /**
   * Wait at most `timeoutMs` for the first selection, for a human-initiated read.
   * @param {{ timeoutMs?: number, signal?: AbortSignal }} [options]
   */
  async function ensureStatus(options) {
    const opts = options !== null && typeof options === 'object' ? options : {};
    // A human-initiated read is also the manual "detect again" entry point: a
    // failed selection is dropped so a fixed installation is picked up without a
    // restart. A successful selection is never replaced here, because a live relay
    // is already running against it.
    if (selection !== undefined) {
      if (selection.ok === true) return snapshot();
      redetect();
    }
    const timeoutMs = Number.isFinite(opts.timeoutMs) && opts.timeoutMs > 0 ? opts.timeoutMs : 5000;
    /** @type {NodeJS.Timeout|undefined} */
    let timer;
    const timeout = new Promise((resolve) => {
      timer = setTimeout(() => resolve(undefined), timeoutMs);
      timer.unref?.();
    });
    /** @type {object|undefined} */
    let observed;
    try {
      observed = await Promise.race([select(undefined, opts.signal), timeout]);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
    // A timeout leaves `observed` undefined; otherwise report exactly what this
    // read observed, cached or not.
    return snapshotOf(observed);
  }

  /** Forget the cached selection so the next call resolves again (manual re-detect). */
  function redetect() {
    selection = undefined;
    probeCache?.clear?.();
  }

  /** Release the discovery. */
  async function dispose() {
    disposed = true;
    selection = undefined;
    inFlight = undefined;
    try {
      probeCache?.clear?.();
    } catch {
      // The cache is in-memory only; a failed clear is harmless on shutdown.
    }
  }

  return { select, status, ensureStatus, redetect, dispose, cancel: dispose };
}

/**
 * @param {unknown} value
 * @returns {string|undefined} a usable absolute path when one is present.
 */
export function selectionPath(value) {
  if (value === null || typeof value !== 'object') return undefined;
  const candidate = /** @type {Record<string, unknown>} */ (value).path;
  return typeof candidate === 'string' && candidate !== '' ? candidate : undefined;
}

/** True when a file exists and is readable as a regular file. */
export function isRegularFile(filePath) {
  try {
    return fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}
