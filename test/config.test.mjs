import assert from 'node:assert/strict'
import test from 'node:test'

import { DEFAULTS, DEPRECATED_FIELDS, resolveConfig } from '../lib/config.js'

/** Collect warnings so assertions can check that a correction was reported once. */
function recorder() {
  const warnings = []
  return { warnings, logger: { warn: (message) => warnings.push(String(message)) } }
}

test('an empty config resolves to the documented defaults', () => {
  const settings = resolveConfig({})
  assert.equal(settings.serverName, 'basemind')
  assert.equal(settings.command, 'basemind')
  assert.equal(settings.commandExplicit, false)
  assert.deepEqual(settings.args, ['serve'])
  assert.deepEqual(settings.env, {})
  assert.equal(settings.toolCallTimeoutMs, 120_000)
  assert.equal(settings.startupTimeoutMs, 60_000)
  assert.equal(settings.maxClients, 32)
  assert.equal(settings.approvedMajor, 0)
  assert.equal(settings.failOnStartupError, false)
  assert.equal(settings.logStderr, true)
})

test('missing, null and array configs fall back to defaults without throwing', () => {
  for (const raw of [undefined, null, [], 'nonsense', 42]) {
    const settings = resolveConfig(raw)
    assert.equal(settings.serverName, DEFAULTS.serverName)
    assert.deepEqual(settings.args, ['serve'])
  }
})

test('dashboard settings default to on and accept booleans, strings and invalid values', () => {
  assert.equal(DEFAULTS.dashboard, true)
  assert.equal(DEFAULTS.dashboardHistory, true)
  const defaults = resolveConfig({})
  assert.equal(defaults.dashboard, true)
  assert.equal(defaults.dashboardHistory, true)
  assert.equal(resolveConfig({ dashboard: false }).dashboard, false)
  assert.equal(resolveConfig({ dashboardHistory: false }).dashboardHistory, false)
  assert.equal(resolveConfig({ dashboard: 'false' }).dashboard, false)
  assert.equal(resolveConfig({ dashboardHistory: 'false' }).dashboardHistory, false)

  const { warnings, logger } = recorder()
  const invalid = resolveConfig({ dashboard: 'nonsense', dashboardHistory: 7 }, { logger })
  assert.equal(invalid.dashboard, true)
  assert.equal(invalid.dashboardHistory, true)
  assert.equal(warnings.length, 2, 'each invalid setting warns once')
})

test('the resolved settings object is frozen', () => {
  const settings = resolveConfig({})
  assert.equal(Object.isFrozen(settings), true)
  assert.equal(Object.isFrozen(settings.args), true)
  assert.equal(Object.isFrozen(settings.env), true)
})

test('an invalid serverName warns once and falls back to basemind', () => {
  const { warnings, logger } = recorder()
  const settings = resolveConfig({ serverName: 'bad name!' }, { logger })
  assert.equal(settings.serverName, 'basemind')
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /serverName/)
})

test('a valid serverName is preserved verbatim', () => {
  assert.equal(resolveConfig({ serverName: 'basemind-repo_2' }).serverName, 'basemind-repo_2')
})

test('args keep only strings and default when not an array', () => {
  assert.deepEqual(resolveConfig({ args: ['serve', '--verbose', 7, null] }).args, ['serve', '--verbose'])
  assert.deepEqual(resolveConfig({ args: 'serve' }).args, ['serve'])
})

test('a configured --root in args is preserved here and stripped later by the launcher', () => {
  assert.deepEqual(resolveConfig({ args: ['serve', '--root', '/tmp/x'] }).args, ['serve', '--root', '/tmp/x'])
})

test('env keeps string values only and merges into a fresh object', () => {
  const settings = resolveConfig({ env: { BASEMIND_LOG: 'debug', PORT: 7 } })
  assert.deepEqual(settings.env, { BASEMIND_LOG: 'debug' })
  assert.deepEqual(resolveConfig({ env: 'x' }).env, {})
})

test('timeouts and maxClients are clamped into their supported ranges', () => {
  assert.equal(resolveConfig({ toolCallTimeoutMs: 10 }).toolCallTimeoutMs, 1_000)
  assert.equal(resolveConfig({ toolCallTimeoutMs: 9_999_999 }).toolCallTimeoutMs, 3_600_000)
  assert.equal(resolveConfig({ toolCallTimeoutMs: '5000' }).toolCallTimeoutMs, 5_000)
  assert.equal(resolveConfig({ startupTimeoutMs: 1 }).startupTimeoutMs, 1_000)
  assert.equal(resolveConfig({ startupTimeoutMs: 10_000_000 }).startupTimeoutMs, 600_000)
  assert.equal(resolveConfig({}).coldStartTimeoutMs, 15_000)
  assert.equal(resolveConfig({ coldStartTimeoutMs: 0 }).coldStartTimeoutMs, 0)
  assert.equal(resolveConfig({ coldStartTimeoutMs: 500 }).coldStartTimeoutMs, 500)
  assert.equal(resolveConfig({ coldStartTimeoutMs: 10_000_000 }).coldStartTimeoutMs, 120_000)
  assert.equal(resolveConfig({ maxClients: 0 }).maxClients, 1)
  assert.equal(resolveConfig({ maxClients: 999 }).maxClients, 256)
})

test('a non-numeric timeout warns and keeps the default', () => {
  const { warnings, logger } = recorder()
  const settings = resolveConfig({ toolCallTimeoutMs: 'soon' }, { logger })
  assert.equal(settings.toolCallTimeoutMs, DEFAULTS.toolCallTimeoutMs)
  assert.equal(warnings.length, 1)
})

test('booleans accept real booleans and the strings true/false', () => {
  assert.equal(resolveConfig({ logStderr: true }).logStderr, true)
  assert.equal(resolveConfig({ dashboard: 'true' }).dashboard, true)
  assert.equal(resolveConfig({ logStderr: 'false' }).logStderr, false)
  assert.equal(resolveConfig({ failOnStartupError: 'false' }).failOnStartupError, false)
})

test('an invalid boolean warns and keeps the default', () => {
  const { warnings, logger } = recorder()
  const settings = resolveConfig({ skills: 3 }, { logger })
  assert.equal(settings.skills, DEFAULTS.skills)
  assert.equal(warnings.length, 1)
})

test('a blank command falls back to the default and is not explicit', () => {
  const { warnings, logger } = recorder()
  const settings = resolveConfig({ command: '   ' }, { logger })
  assert.equal(settings.command, 'basemind')
  assert.equal(settings.commandExplicit, false)
  assert.match(warnings[0], /command/)
})

test('an explicit command survives validation and is marked explicit', () => {
  const settings = resolveConfig({ command: 'C:/Tools/basemind.exe' })
  assert.equal(settings.command, 'C:/Tools/basemind.exe')
  assert.equal(settings.commandExplicit, true)
})

test('discoveryRoot defaults to agent and keeps every known strategy', () => {
  assert.equal(resolveConfig({}).discoveryRoot, 'agent')
  for (const mode of ['agent', 'agent-first', 'default']) {
    assert.equal(resolveConfig({ discoveryRoot: mode }).discoveryRoot, mode)
  }
})

test('an unknown discoveryRoot warns once and falls back to agent', () => {
  const { warnings, logger } = recorder()
  const settings = resolveConfig({ discoveryRoot: 'launch-directory' }, { logger })
  assert.equal(settings.discoveryRoot, 'agent')
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /discoveryRoot/)
})

test('approvedMajor defaults to the initial baseline and accepts a non-negative integer', () => {
  assert.equal(DEFAULTS.approvedMajor, 0)
  assert.equal(resolveConfig({}).approvedMajor, 0)
  assert.equal(resolveConfig({ approvedMajor: 0 }).approvedMajor, 0)
  assert.equal(resolveConfig({ approvedMajor: 1 }).approvedMajor, 1)
  assert.equal(resolveConfig({ approvedMajor: '2' }).approvedMajor, 2)
})

test('an invalid approvedMajor warns and falls back to the baseline instead of widening access', () => {
  for (const value of [-1, 1.5, 'abc', true]) {
    const { warnings, logger } = recorder()
    const settings = resolveConfig({ approvedMajor: value }, { logger })
    assert.equal(settings.approvedMajor, DEFAULTS.approvedMajor, `approvedMajor=${String(value)}`)
    assert.equal(warnings.length, 1)
  }
})

test('every field v0.2.3 still supports is resolved and frozen', () => {
  const settings = resolveConfig({})
  for (const key of [
    'serverName',
    'command',
    'commandExplicit',
    'args',
    'env',
    'toolCallTimeoutMs',
    'startupTimeoutMs',
    'coldStartTimeoutMs',
    'maxClients',
    'approvedMajor',
    'failOnStartupError',
    'logStderr',
    'discoveryRoot',
    'skills',
    'bootstrap',
    'cliTool',
    'dashboard',
    'dashboardHistory',
  ]) {
    assert.equal(Object.hasOwn(settings, key), true, `${key} must be resolved`)
  }
  assert.equal(Object.isFrozen(settings), true)
})

test('the retired installer fields are gone from the resolved settings', () => {
  const settings = resolveConfig({})
  for (const key of DEPRECATED_FIELDS) {
    assert.equal(Object.hasOwn(DEFAULTS, key), false, `${key} must not keep a default`)
    assert.equal(Object.hasOwn(settings, key), false, `${key} must not be resolved`)
  }
  assert.deepEqual([...DEPRECATED_FIELDS].sort(), [
    'autoProvision',
    'binaryDownload',
    'binaryFallback',
    'binaryPolicy',
    'npxSpec',
  ])
})

test('retired fields in a row config are ignored without a warning', () => {
  const { warnings, logger } = recorder()
  const settings = resolveConfig({ binaryDownload: true, binaryPolicy: 'any', npxSpec: 'basemind@latest' }, { logger })
  assert.equal(warnings.length, 0)
  assert.equal(Object.hasOwn(settings, 'binaryDownload'), false)
})
