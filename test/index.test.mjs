import assert from 'node:assert/strict'
import { spawn as spawnChild } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after } from 'node:test'
import { fileURLToPath } from 'node:url'

import { apply, name, inject } from '../index.js'

// The binary manager writes state.json under $DSH_HOME; a unit test must never
// touch the real one. Own the directory for this test process.
const TEST_DSH_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-basemind-home-'))
process.env.DSH_HOME = TEST_DSH_HOME
after(() => {
  fs.rmSync(TEST_DSH_HOME, { recursive: true, force: true })
})

const here = path.dirname(fileURLToPath(import.meta.url))
const FIXTURES = path.join(here, '..', 'fixtures')
const FAKE_SERVER = path.join(FIXTURES, 'fake-mcp-server.mjs')
const FAKE_BASEMIND = path.join(FIXTURES, process.platform === 'win32' ? 'fake-basemind.cmd' : 'fake-basemind.sh')

// The POSIX launcher resolves its sibling modules from its own directory, so a
// copy in os.tmpdir() would start `--version` but fail `serve` with
// MODULE_NOT_FOUND. It is executed in place instead, which requires the git exec
// bit (100755). Fail here in milliseconds rather than in three 15 s waits.
if (process.platform !== 'win32') {
  assert.ok(
    (fs.statSync(FAKE_BASEMIND).mode & 0o111) !== 0,
    'fixtures/fake-basemind.sh must be executable in git (mode 100755); ' +
      'restore it with: git update-index --chmod=+x fixtures/fake-basemind.sh && chmod +x fixtures/fake-basemind.sh',
  )
}

/**
 * Path to the fake BaseMind launcher that actually runs here: Windows uses the
 * .cmd wrapper, POSIX runs the checked-in shell launcher in place.
 * @returns {string}
 */
function fakeBasemind() {
  return FAKE_BASEMIND
}
const ROOT_A = path.resolve(here, '..')
const ROOT_B = FIXTURES

/** Poll until `predicate` is truthy or the deadline passes. */
async function waitFor(predicate, { timeoutMs = 15_000, intervalMs = 25, label = 'condition' } = {}) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const value = await predicate()
    if (value) return value
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${label}`)
    await new Promise((resolve) => setTimeout(resolve, intervalMs))
  }
}

/** Adapt a real node child process to the DSH `SubprocessHandle` shape. */
function adapt(child) {
  const outChunks = []
  const errChunks = []
  child.stdout?.on?.('data', (chunk) => outChunks.push(Buffer.from(chunk)))
  child.stderr?.on?.('data', (chunk) => errChunks.push(Buffer.from(chunk)))
  const collected = {
    stdout: {
      readFrom() {
        return { text: Buffer.concat(outChunks).toString('utf8'), lossy: false, spillPath: undefined }
      },
    },
    stderr: {
      readFrom() {
        return { text: Buffer.concat(errChunks).toString('utf8'), lossy: false, spillPath: undefined }
      },
    },
  }
  const done = new Promise((resolve) => {
    child.once('exit', (exitCode, signal) => resolve({ exitCode, signal: signal ?? null }))
    child.once('error', () => resolve({ exitCode: null, signal: null }))
  })
  return {
    stdin: child.stdin,
    stdout: child.stdout,
    stderr: child.stderr,
    collected,
    done,
    terminate() {
      try {
        child.kill('SIGKILL')
      } catch {
        // Already exited.
      }
    },
    async waitForExit(signal) {
      if (child.exitCode !== null || child.signalCode !== null) return true
      return new Promise((resolve) => {
        const timer = setTimeout(() => resolve(false), 3_000)
        timer.unref?.()
        child.once('exit', () => {
          clearTimeout(timer)
          resolve(true)
        })
        signal?.addEventListener('abort', () => {
          clearTimeout(timer)
          resolve(false)
        })
      })
    },
  }
}

/**
 * A cordis-shaped context with the DSH surfaces the plugin uses, backed by the
 * real subprocess API shape and a scripted MCP server process.
 */
function createFakeContext({
  defaultDirectory = ROOT_A,
  launchable = true,
  failRoots = [],
  rejectRegistration = false,
  ensureDelayMs = 0,
  agents = [],
} = {}) {
  const tools = new Map()
  const commands = new Map()
  const skillProviders = new Set()
  const spawned = []
  const warnings = []
  const sections = []
  const providers = new Map()
  const listeners = new Map()
  const current = { directory: defaultDirectory }
  // Optional Cordis services mounted through `provide()`, and the `ctx.inject`
  // callbacks still waiting for one of them (the Dashboard waits for `webServer`).
  const services = new Map()
  const pendingInjections = []

  const ctx = {
    warnings,
    spawned,
    tools: {
      register(definition) {
        if (rejectRegistration) throw new Error(`fake registry rejected ${definition.name}`)
        if (tools.has(definition.name)) throw new Error(`duplicate tool name ${definition.name}`)
        tools.set(definition.name, definition)
        let disposed = false
        return () => {
          if (disposed) return
          disposed = true
          if (tools.get(definition.name) === definition) tools.delete(definition.name)
        }
      },
      get(toolName) {
        return tools.get(toolName)
      },
      schemas() {
        return [...tools.values()]
      },
    },
    systemPrompt: {
      section(section) {
        // alpha.4 accepts a duplicate name and resolves the latest registration
        // (system-prompt/src/index.ts:547-566, :704-714). Rejecting duplicates here
        // would hide exactly the shadowing this suite has to catch.
        sections.push(section)
        return () => {
          const index = sections.indexOf(section)
          if (index >= 0) sections.splice(index, 1)
        }
      },
      getSectionOrder(sectionName) {
        if (sectionName !== 'MCP_SERVERS') throw new Error(`unknown section ${sectionName}`)
        return 3_100
      },
    },
    workingDirectory: {
      defaultDirectory,
      async ensure() {
        // A slow or remote cwd: the plugin must bound the first turn without losing
        // the directory that arrives late.
        if (ensureDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, ensureDelayMs))
        return current.directory
      },
    },
    mcpResources: {
      register(server, provider) {
        if (providers.has(server)) throw new Error(`duplicate resource server ${server}`)
        providers.set(server, provider)
        return () => providers.delete(server)
      },
    },
    logger: {
      warn: (message) => warnings.push(String(message)),
      error: (message) => warnings.push(String(message)),
      debug: () => {},
      info: () => {},
    },
    commands: {
      register(definition) {
        if (commands.has(definition.name)) throw new Error(`duplicate command ${definition.name}`)
        commands.set(definition.name, definition)
        return () => commands.delete(definition.name)
      },
      get(name) {
        return commands.get(name)
      },
      keys() {
        return [...commands.keys()]
      },
    },
    skills: {
      registerProvider(factory) {
        const control = { invalidations: 0, invalidate() { control.invalidations += 1 } }
        const provider = factory(control)
        skillProviders.add(provider)
        return () => skillProviders.delete(provider)
      },
    },
    skillProviders,
    get(key) {
      if (services.has(key)) return services.get(key)
      if (key === 'mcpResources') return ctx.mcpResources
      if (key === 'commands') return ctx.commands
      if (key === 'skills') return ctx.skills
      // A live recomposition starts the plugin with sessions already open; the
      // plugin reads them through this service instead of waiting for an event.
      if (key === 'agents') return { list: () => agents, currentInitiator: () => undefined }
      return undefined
    },
    /**
     * Cordis `ctx.inject`: run the callback now when every named service is
     * present, otherwise when `provide()` mounts the last one. The Dashboard's
     * late Web-server registration is the only caller.
     */
    inject(names, callback) {
      const wanted = Array.isArray(names) ? names : [names]
      const ready = () => wanted.every((key) => services.has(key))
      const entry = { wanted, callback }
      if (ready()) callback()
      else pendingInjections.push(entry)
      return () => {
        const index = pendingInjections.indexOf(entry)
        if (index >= 0) pendingInjections.splice(index, 1)
      }
    },
    /** Mount (or replace) an optional service and release the waiting injections. */
    provide(key, service) {
      services.set(key, service)
      for (const entry of [...pendingInjections]) {
        if (!entry.wanted.every((name) => services.has(name))) continue
        pendingInjections.splice(pendingInjections.indexOf(entry), 1)
        entry.callback()
      }
      return service
    },
    on(event, listener) {
      const list = listeners.get(event) ?? []
      list.push(listener)
      listeners.set(event, list)
      return () => {
        const currentList = listeners.get(event) ?? []
        const index = currentList.indexOf(listener)
        if (index >= 0) currentList.splice(index, 1)
      }
    },
    // Cordis dispatches `ctx.serial(...)` by awaiting each listener's return
    // value; mirror that so a creation-listener test can await the same promise
    // the host awaits. Synchronous throws still surface from `emit` itself.
    emit(event, ...args) {
      const results = []
      for (const listener of [...(listeners.get(event) ?? [])]) results.push(listener(...args))
      return Promise.all(results)
    },
    effect(callback) {
      const cleanup = callback()
      ctx.cleanups.push(cleanup)
      return cleanup
    },
    cleanups: [],
    subprocess: {
      async resolveExecutable(command, env, signal) {
        signal?.throwIfAborted?.()
        if (!launchable) throw new Error(`fake subprocess: command ${String(command)} was not found on PATH`)
        if (typeof command === 'string' && /[\\/]/.test(command)) return command
        if (command === 'cmd.exe' || command === process.env.ComSpec) return command
        throw new Error(`fake subprocess: command ${String(command)} was not found on PATH`)
      },
      spawn(spec) {
        if (failRoots.some((root) => root.toLowerCase() === String(spec.cwd).toLowerCase())) {
          throw new Error(`fake subprocess: cannot start a relay in ${String(spec.cwd)}`)
        }
        // Honour the spec's stdio dispositions: the version probe spawns with
        // stdin 'ignore', and a piped stdin there would keep the child alive.
        const mode = (value) => (value === 'ignore' || value === 'inherit' ? value : 'pipe')
        const child = spawnChild(spec.argv[0], spec.argv.slice(1), {
          cwd: spec.cwd,
          env: spec.env,
          stdio: [mode(spec.stdio?.stdin), mode(spec.stdio?.stdout), mode(spec.stdio?.stderr)],
          windowsHide: true,
        })
        const handle = adapt(child)
        spawned.push(handle)
        return handle
      },
    },
    sections,
    providers,
    setDirectory(directory) {
      current.directory = directory
    },
  }
  return ctx
}

/**
 * Row config that runs the checked-in fake BaseMind launcher. The launcher answers
 * `--version` with `basemind 0.34.0`, so discovery selects it for real.
 * `agent-first` keeps the eager-discovery tests unchanged; the shipped default is
 * `agent`, which is covered by its own tests.
 */
function fakeSettings(extra = {}) {
  return {
    command: fakeBasemind(),
    args: ['serve'],
    discoveryRoot: 'agent-first',
    env: { FAKE_MCP_IGNORE_STDIN_CLOSE: '1', ...(extra.env ?? {}) },
    ...extra,
    ...(extra.env === undefined ? {} : { env: { FAKE_MCP_IGNORE_STDIN_CLOSE: '1', ...extra.env } }),
  }
}

/** Call one registered tool through its definition, the way the registry would. */
function call(ctx, toolName, args, { agent = { id: 'agent-1' } } = {}) {
  const definition = ctx.tools.get(toolName)
  assert.ok(definition, `tool ${toolName} is registered`)
  return definition.execute(args, { agent, signal: new AbortController().signal })
}

/** Unload every effect the plugin registered. */
async function unload(ctx) {
  for (const cleanup of [...ctx.cleanups].reverse()) {
    if (typeof cleanup === 'function') await cleanup()
  }
  ctx.cleanups.length = 0
}

/** The exact paths the Dashboard registers; the client mirrors the same family. */
const DASHBOARD_ROUTE_PATHS = [
  '/api/dsh-basemind-dashboard/diagnostics',
  '/api/dsh-basemind-dashboard/overview',
  '/api/dsh-basemind-dashboard/scan',
  '/api/dsh-basemind-dashboard/statistics',
  '/api/dsh-basemind-dashboard/workspaces',
]

/**
 * A stand-in for the host Web server: it keys exact routes by path alone and
 * throws on a duplicate, so a second registration is observable.
 * @param {string[]} [events] records disposals, for the shutdown-order test
 */
function fakeWebServer(events = []) {
  const routes = []
  let registerCalls = 0
  return {
    routes,
    get registerCalls() {
      return registerCalls
    },
    register(route) {
      registerCalls += 1
      if (routes.some((existing) => existing.path === route.path)) {
        throw new Error(`duplicate route ${route.path}`)
      }
      routes.push(route)
      let disposed = false
      return () => {
        if (disposed) return
        disposed = true
        events.push('route:dispose')
        const index = routes.indexOf(route)
        if (index >= 0) routes.splice(index, 1)
      }
    },
  }
}

test('the module exports the documented plugin entry', () => {
  assert.equal(name, 'dsh-basemind-plugin')
  assert.deepEqual(inject, ['tools', 'subprocess', 'workingDirectory', 'systemPrompt'])
})

test('registers discovered tools, the instructions section and the resource provider', async (t) => {
  const ctx = createFakeContext()
  t.after(() => unload(ctx))
  apply(ctx, fakeSettings())

  await waitFor(() => ctx.tools.get('mcp__basemind__code') !== undefined, { label: 'tools to register' })
  assert.ok(ctx.tools.get('mcp__basemind__admin'))

  const section = ctx.sections.find((entry) => entry.name === 'mcp:basemind:plugin')
  assert.ok(section, 'the instructions section is registered under the plugin-suffixed name')
  assert.equal(section.order, 3_100)
  assert.equal(section.interpolate, false)
  assert.match(section.text, /FAKE BASEMIND INSTRUCTIONS/)

  assert.ok(ctx.providers.has('basemind'), 'the resource provider is registered')
  const provider = ctx.providers.get('basemind')
  const listed = await provider.request(
    { method: 'resources/list' },
    { agent: { id: 'agent-1' }, signal: new AbortController().signal },
  )
  assert.equal(listed.resources[0].uri, 'fake://status')
  const read = await provider.request(
    { method: 'resources/read', uri: 'fake://status' },
    { agent: { id: 'agent-1' }, signal: new AbortController().signal },
  )
  assert.match(read.contents[0].text, /fake:\/\/status/)
})

test('adopts an Agent that already exists instead of waiting for agent/created', async (t) => {
  // A Plugin Manager enable recomposes the row while sessions are still open;
  // those Agents were created earlier and never emit `agent/created` again.
  const ctx = createFakeContext({ agents: [{ id: 'agent-existing' }] })
  t.after(() => unload(ctx))
  // `agent` mode has no root at all until one is adopted, which is exactly the
  // state a live re-enable leaves behind.
  apply(ctx, fakeSettings({ discoveryRoot: 'agent' }))

  await waitFor(() => ctx.tools.get('mcp__basemind__admin') !== undefined, {
    label: 'tools to register for the already-running Agent',
  })
  assert.ok(
    ctx.sections.some((entry) => entry.name === 'mcp:basemind:plugin'),
    'the prompt section is registered as well',
  )
})

test('never shadows the MCP row instructions section of the same server name', async (t) => {
  const ctx = createFakeContext()
  t.after(() => unload(ctx))
  // DSH's MCP client registers `mcp:<server>` for a row's own instructions
  // (mcp-client/src/server-context.ts:36). alpha.4 keeps the latest registration,
  // so the plugin must not compete for that exact name.
  const rowSection = { name: 'mcp:basemind', order: 3_100, text: 'USER MCP ROW INSTRUCTIONS', interpolate: false }
  ctx.systemPrompt.section(rowSection)

  apply(ctx, fakeSettings())
  await waitFor(() => ctx.sections.some((entry) => entry.name === 'mcp:basemind:plugin'), {
    label: 'the plugin instructions section',
  })

  assert.ok(ctx.sections.includes(rowSection), 'the MCP row section survives')
  assert.equal(rowSection.text, 'USER MCP ROW INSTRUCTIONS', 'the MCP row text is not overwritten')
  assert.deepEqual(
    ctx.sections.filter((entry) => String(entry.name).startsWith('mcp:basemind')).map((entry) => entry.name).sort(),
    ['mcp:basemind', 'mcp:basemind:bootstrap', 'mcp:basemind:plugin'],
    'the row section coexists with both of the plugin sections',
  )
})

test('routes each call to the relay of the calling workspace directory', async (t) => {
  const ctx = createFakeContext({ defaultDirectory: ROOT_A })
  t.after(() => unload(ctx))
  apply(ctx, fakeSettings())
  await waitFor(() => ctx.tools.get('mcp__basemind__admin') !== undefined, { label: 'tools to register' })

  const first = await call(ctx, 'mcp__basemind__admin', { mode: 'status' })
  assert.equal(JSON.parse(first.text).root, ROOT_A)

  ctx.setDirectory(ROOT_B)
  const second = await call(ctx, 'mcp__basemind__admin', { mode: 'status' })
  assert.equal(JSON.parse(second.text).root, ROOT_B)
})

test('re-registers the tool generation when BaseMind announces a tool list change', async (t) => {
  const ctx = createFakeContext()
  t.after(() => unload(ctx))
  apply(ctx, fakeSettings())
  await waitFor(() => ctx.tools.get('mcp__basemind__admin') !== undefined, { label: 'tools to register' })

  await call(ctx, 'mcp__basemind__admin', { mode: 'add-tool' })
  await waitFor(() => ctx.tools.get('mcp__basemind__extra') !== undefined, { label: 'the new tool to register' })
  assert.ok(ctx.tools.get('mcp__basemind__code'), 'the other tools survive the re-sync')
})

test('stays inactive when another provider already registered the tool names', async (t) => {
  const ctx = createFakeContext()
  t.after(() => unload(ctx))
  const foreign = { name: 'mcp__basemind__code', description: 'foreign', parameters: { type: 'object', properties: {} } }
  ctx.tools.register(foreign)

  apply(ctx, fakeSettings())
  await waitFor(() => ctx.warnings.some((message) => /already registered/.test(message)), {
    label: 'the collision warning',
  })
  assert.equal(ctx.tools.schemas().length, 1)
  assert.equal(ctx.tools.get('mcp__basemind__code'), foreign, 'the existing provider keeps its tool')
  assert.equal(ctx.sections.length, 0, 'nothing else is registered on a collision')
})

test('keeps the harness usable when BaseMind cannot be launched', async (t) => {
  const ctx = createFakeContext({ launchable: false })
  t.after(() => unload(ctx))
  apply(ctx, fakeSettings())

  await waitFor(() => ctx.warnings.some((message) => /startup failed/.test(message)), {
    label: 'the startup warning',
  })
  assert.equal(ctx.tools.schemas().length, 0)
  assert.equal(ctx.sections.length, 0)
  assert.equal(ctx.providers.size, 0)
})

test('an agent creation retries a failed startup immediately', async (t) => {
  const ctx = createFakeContext({ launchable: false })
  t.after(() => unload(ctx))
  apply(ctx, fakeSettings())
  await waitFor(() => ctx.warnings.some((message) => /startup failed/.test(message)), {
    label: 'the first failure',
  })
  const before = ctx.warnings.length
  ctx.emit('agent/created', { agent: { id: 'agent-2' } })
  await waitFor(() => ctx.warnings.length > before, { label: 'the retry attempt', timeoutMs: 5_000 })
  assert.match(ctx.warnings[ctx.warnings.length - 1], /startup failed/)
})

test('a new Agent waits, bounded, for a slow relay before its first turn is released', async (t) => {
  const ctx = createFakeContext()
  t.after(() => unload(ctx))
  apply(ctx, fakeSettings({
    discoveryRoot: 'agent',
    coldStartTimeoutMs: 10_000,
    env: { FAKE_MCP_INIT_DELAY_MS: '500' },
  }))
  ctx.setDirectory(ROOT_A)
  assert.equal(ctx.tools.schemas().length, 0, 'nothing starts before a session exists')

  const started = Date.now()
  const creating = ctx.emit('agent/created', { agent: { id: 'agent-cold' } })
  assert.equal(ctx.tools.get('mcp__basemind__admin'), undefined, 'the handshake is still in flight')
  await creating
  const elapsed = Date.now() - started

  assert.ok(elapsed >= 300, `creation waited for the relay (${String(elapsed)} ms)`)
  assert.ok(ctx.tools.get('mcp__basemind__admin'), 'the tools exist once creation resolves')
  assert.ok(
    ctx.sections.some((section) => String(section.name).startsWith('mcp:basemind')),
    'the instructions section exists once creation resolves',
  )
  assert.equal(ctx.warnings.some((message) => /not ready within/.test(message)), false)
})

test('a second Agent created during the handshake waits for the same relay', async (t) => {
  const ctx = createFakeContext()
  t.after(() => unload(ctx))
  apply(ctx, fakeSettings({
    discoveryRoot: 'agent',
    coldStartTimeoutMs: 10_000,
    env: { FAKE_MCP_INIT_DELAY_MS: '500' },
  }))
  ctx.setDirectory(ROOT_A)

  const started = Date.now()
  const first = ctx.emit('agent/created', { agent: { id: 'agent-cold-1' } })
  const second = ctx.emit('agent/created', { agent: { id: 'agent-cold-2' } })
  await Promise.all([first, second])

  assert.ok(Date.now() - started >= 300, 'the second creation joins the in-flight relay')
  assert.ok(ctx.tools.get('mcp__basemind__admin'))
  assert.equal(
    ctx.spawned.filter((handle) => handle.stdin !== null).length,
    1,
    'one relay serves both creations',
  )
})

test('a relay that misses the cold-start budget never hangs the first turn', async (t) => {
  const ctx = createFakeContext()
  t.after(() => unload(ctx))
  apply(ctx, fakeSettings({
    discoveryRoot: 'agent',
    coldStartTimeoutMs: 200,
    env: { FAKE_MCP_INIT_DELAY_MS: '1500' },
  }))
  ctx.setDirectory(ROOT_A)

  const started = Date.now()
  await ctx.emit('agent/created', { agent: { id: 'agent-slow' } })
  const elapsed = Date.now() - started

  assert.ok(elapsed < 3_000, `creation returned inside the budget (${String(elapsed)} ms)`)
  assert.match(ctx.warnings.join('\n'), /not ready within 200 ms/)
  // The attempt keeps running in the background and still registers one generation.
  await waitFor(() => ctx.tools.get('mcp__basemind__admin') !== undefined, { label: 'the late tools' })
  const names = ctx.tools.schemas().map((definition) => definition.name)
  assert.equal(new Set(names).size, names.length, 'no tool is registered twice')
  assert.equal(ctx.warnings.some((message) => /tool registration failed/.test(message)), false)
})

test('coldStartTimeoutMs: 0 keeps the previous non-blocking creation behaviour', async (t) => {
  const ctx = createFakeContext()
  t.after(() => unload(ctx))
  apply(ctx, fakeSettings({
    discoveryRoot: 'agent',
    coldStartTimeoutMs: 0,
    env: { FAKE_MCP_INIT_DELAY_MS: '600' },
  }))
  ctx.setDirectory(ROOT_A)

  const started = Date.now()
  await ctx.emit('agent/created', { agent: { id: 'agent-ungated' } })
  assert.ok(Date.now() - started < 400, 'creation is not gated when the budget is off')
  await waitFor(() => ctx.tools.get('mcp__basemind__admin') !== undefined, { label: 'the background tools' })
})

test('a creation with BaseMind unavailable returns promptly with a diagnostic', async (t) => {
  const ctx = createFakeContext({ launchable: false })
  t.after(() => unload(ctx))
  apply(ctx, fakeSettings({ discoveryRoot: 'agent', coldStartTimeoutMs: 15_000 }))
  ctx.setDirectory(ROOT_A)

  const started = Date.now()
  await ctx.emit('agent/created', { agent: { id: 'agent-unavailable' } })
  const elapsed = Date.now() - started

  assert.ok(elapsed < 5_000, `creation did not wait for the full budget (${String(elapsed)} ms)`)
  assert.match(ctx.warnings.join('\n'), /BaseMind startup failed/)
  assert.equal(ctx.tools.schemas().length, 0)
  assert.equal(ctx.sections.length, 0)
})

test('agent-first still gates the first turn after the deployment default failed', async (t) => {
  // `agent-first` tries the deployment default at apply time. When that directory is not
  // a project the eager attempt fails before any session exists, so the gate must key on
  // the Agent's own root (not "an attempt already happened") or the original gap returns.
  const ctx = createFakeContext({ defaultDirectory: ROOT_B, failRoots: [ROOT_B] })
  ctx.setDirectory(ROOT_A)
  t.after(() => unload(ctx))
  apply(ctx, fakeSettings({ env: { FAKE_MCP_INIT_DELAY_MS: '500' } }))
  await waitFor(() => ctx.warnings.some((message) => /startup failed/.test(message)), {
    label: 'the deployment-default failure',
  })
  assert.equal(ctx.tools.schemas().length, 0)

  const started = Date.now()
  await ctx.emit('agent/created', { agent: { id: 'agent-first-cold' } })
  const elapsed = Date.now() - started

  assert.ok(elapsed >= 300, `creation waited for the Agent root relay (${String(elapsed)} ms)`)
  assert.ok(ctx.tools.get('mcp__basemind__admin'), 'the tools exist once creation resolves')
  assert.ok(
    ctx.sections.some((section) => String(section.name).startsWith('mcp:basemind')),
    'the instructions section exists once creation resolves',
  )
})

test('a working directory that arrives after the cold-start budget still starts the relay', async (t) => {
  // A slow or remote cwd may only bound the first turn, never abandon the root: giving up
  // adoption would leave the whole session without BaseMind until another Agent appears.
  const ctx = createFakeContext({ ensureDelayMs: 600 })
  ctx.setDirectory(ROOT_A)
  t.after(() => unload(ctx))
  apply(ctx, fakeSettings({ discoveryRoot: 'agent', coldStartTimeoutMs: 150 }))

  const started = Date.now()
  await ctx.emit('agent/created', { agent: { id: 'agent-slow-directory' } })
  const elapsed = Date.now() - started

  assert.ok(elapsed < 2_000, `creation returned inside the budget (${String(elapsed)} ms)`)
  assert.equal(ctx.tools.schemas().length, 0, 'the working directory is not known yet')

  await waitFor(() => ctx.tools.get('mcp__basemind__admin') !== undefined, {
    label: 'the late directory adoption',
    timeoutMs: 5_000,
  })
  const status = await call(ctx, 'mcp__basemind__admin', { mode: 'status' })
  assert.equal(JSON.parse(status.text).root, ROOT_A)
})

test('adopts an Agent working directory when the deployment default is not a usable root', async (t) => {
  // BaseMind refuses a root that is not a project, and the deployment fallback
  // directory is often not one; discovery must then follow a real session.
  const ctx = createFakeContext({ defaultDirectory: ROOT_B, failRoots: [ROOT_B] })
  ctx.setDirectory(ROOT_A)
  t.after(() => unload(ctx))
  apply(ctx, fakeSettings())
  await waitFor(() => ctx.warnings.some((message) => /startup failed/.test(message)), {
    label: 'the fallback-root failure',
  })
  assert.equal(ctx.tools.schemas().length, 0)

  ctx.emit('agent/created', { agent: { id: 'agent-3' } })
  await waitFor(() => ctx.tools.get('mcp__basemind__admin') !== undefined, { label: 'tools from the agent root' })

  const status = await call(ctx, 'mcp__basemind__admin', { mode: 'status' })
  assert.equal(JSON.parse(status.text).root, ROOT_A)
})

test('the shipped discoveryRoot default starts nothing before a session exists', async (t) => {
  // `dsh web` started from a checkout has the checkout as its deployment default
  // directory; the default mode must not index it before a session picks a root.
  const ctx = createFakeContext({ defaultDirectory: ROOT_A })
  t.after(() => unload(ctx))
  apply(ctx, { ...fakeSettings(), discoveryRoot: 'agent' })

  await new Promise((resolve) => setTimeout(resolve, 200))
  assert.equal(ctx.spawned.filter((handle) => handle.stdin !== null).length, 0, 'no relay was spawned')
  assert.equal(ctx.tools.schemas().length, 0)
  assert.equal(ctx.sections.length, 0)
  assert.equal(ctx.providers.size, 0)

  ctx.setDirectory(ROOT_A)
  ctx.emit('agent/created', { agent: { id: 'agent-4' } })
  await waitFor(() => ctx.tools.get('mcp__basemind__admin') !== undefined, { label: 'tools after the first session' })
  assert.ok(ctx.sections.length > 0)
  assert.ok(ctx.providers.has('basemind'))
})

test('discoveryRoot: default ignores Agent directories and stays on the deployment default', async (t) => {
  const ctx = createFakeContext({ defaultDirectory: ROOT_B, failRoots: [ROOT_B] })
  ctx.setDirectory(ROOT_A)
  t.after(() => unload(ctx))
  apply(ctx, fakeSettings({ discoveryRoot: 'default' }))
  await waitFor(() => ctx.warnings.some((message) => /startup failed/.test(message)), {
    label: 'the deployment-default failure',
  })

  ctx.emit('agent/created', { agent: { id: 'agent-5' } })
  await new Promise((resolve) => setTimeout(resolve, 300))
  assert.equal(ctx.tools.schemas().length, 0, 'the Agent directory is not a candidate in this mode')
  assert.equal(
    ctx.warnings.some((message) => message.includes(`startup failed for ${ROOT_A}:`)),
    false,
    'no attempt was made against the Agent working directory',
  )
})

test('a failed tool registration leaves no instructions section and no resource provider', async (t) => {
  const ctx = createFakeContext({ rejectRegistration: true })
  t.after(() => unload(ctx))
  apply(ctx, fakeSettings())
  await waitFor(() => ctx.warnings.some((message) => /tool registration failed/.test(message)), {
    label: 'the registration failure',
  })
  assert.equal(ctx.tools.schemas().length, 0)
  assert.equal(ctx.sections.length, 0, 'instructions are registered only after tools exist')
  assert.equal(ctx.providers.size, 0, 'the resource provider is registered only after tools exist')
})

test('unload removes every registration and terminates the spawned relays', async (t) => {
  const ctx = createFakeContext()
  t.after(() => unload(ctx))
  apply(ctx, fakeSettings())
  await waitFor(() => ctx.tools.get('mcp__basemind__code') !== undefined, { label: 'tools to register' })
  assert.ok(ctx.spawned.length >= 1, 'the relay was spawned')

  await unload(ctx)
  assert.equal(ctx.tools.schemas().length, 0)
  assert.equal(ctx.sections.length, 0)
  assert.equal(ctx.providers.size, 0)
  for (const handle of ctx.spawned) {
    assert.equal(await handle.waitForExit(AbortSignal.timeout(5_000)), true, 'the relay exited')
  }
})

test('a 0.34 profile registers the verb tools and none of the retired names', async (t) => {
  const ctx = createFakeContext()
  t.after(() => unload(ctx))
  apply(ctx, fakeSettings({ env: { FAKE_MCP_PROFILE: '0.34' } }))
  await waitFor(() => ctx.tools.get('mcp__basemind__code_grep') !== undefined, { label: 'the verb tools' })

  for (const name of ['code_outline', 'code_grep', 'code_read', 'find_files', 'index_status']) {
    assert.ok(ctx.tools.get(`mcp__basemind__${name}`), `${name} is registered`)
  }
  for (const retired of ['code', 'git', 'memory', 'admin', 'graph', 'web', 'shell', 'workspace', 'agents']) {
    assert.equal(ctx.tools.get(`mcp__basemind__${retired}`), undefined, `${retired} must not be registered`)
  }
})

test('a 0.34 call keeps structuredContent in the tool envelope', async (t) => {
  const ctx = createFakeContext()
  t.after(() => unload(ctx))
  apply(ctx, fakeSettings({ env: { FAKE_MCP_PROFILE: '0.34' } }))
  await waitFor(() => ctx.tools.get('mcp__basemind__code_grep') !== undefined, { label: 'the verb tools' })

  const value = await call(ctx, 'mcp__basemind__code_grep', { pattern: 'add' })
  assert.match(value.text, /^# src\/math\.js/)
  assert.equal(value.isError, false)
  assert.deepEqual(value.structuredContent.hits, { 'src/math.js': { add: ['1: function add(a, b)'] } })
})

test('a 0.34 fixable error reaches the model with its code', async (t) => {
  const ctx = createFakeContext()
  t.after(() => unload(ctx))
  apply(ctx, fakeSettings({ env: { FAKE_MCP_PROFILE: '0.34' } }))
  await waitFor(() => ctx.tools.get('mcp__basemind__code_read') !== undefined, { label: 'the verb tools' })

  await assert.rejects(() => call(ctx, 'mcp__basemind__code_read', { path: 'src/math.js' }), /invalid_argument/)
})


test('a selected binary registers the CLI tool, bootstrap text, the basemind skill and /basemind-status', async (t) => {
  const ctx = createFakeContext()
  t.after(() => unload(ctx))
  apply(ctx, fakeSettings())

  await waitFor(() => ctx.tools.get('mcp__basemind__cli') !== undefined, { label: 'the CLI tool' })
  assert.ok(ctx.tools.get('mcp__basemind__code'), 'the MCP tools are registered too')

  const bootstrap = ctx.sections.find((entry) => entry.name === 'mcp:basemind:bootstrap')
  assert.ok(bootstrap, 'the bootstrap section is registered')
  const text = bootstrap.text()
  assert.match(text, /mcp__basemind__cli/)
  assert.doesNotMatch(text, /0\.34\.0/, 'the bootstrap note carries no version-specific text')

  assert.equal(ctx.skillProviders.size, 1, 'the skills provider is registered')
  const provider = [...ctx.skillProviders][0]
  const listed = await provider.list()
  assert.equal(listed.length, 1, 'exactly one DSH-specific skill is listed')
  assert.equal(listed[0].name, 'basemind')
  assert.equal(listed[0].rank, 1000)
  assert.equal(listed[0].provider, 'basemind')

  const command = ctx.commands.get('basemind-status')
  assert.ok(command, '/basemind-status is registered')
  const result = await command.handler()
  assert.equal(result.kind, 'success')
  assert.match(result.text, /0\.34\.0/)
  assert.match(result.text, /selected\s+: yes/)
})

test('an unavailable binary registers nothing but keeps /basemind-status usable', async (t) => {
  const ctx = createFakeContext({ launchable: false })
  t.after(() => unload(ctx))
  apply(ctx, fakeSettings({ command: 'basemind' }))

  await waitFor(() => ctx.warnings.some((message) => /startup failed/.test(message)), { label: 'the startup failure' })
  assert.equal(ctx.tools.schemas().length, 0)
  assert.equal(ctx.sections.length, 0)
  assert.equal(ctx.skillProviders.size, 0)

  const command = ctx.commands.get('basemind-status')
  assert.ok(command, '/basemind-status stays available when BaseMind is not')
  const result = await command.handler()
  assert.equal(result.kind, 'success')
  assert.match(result.text, /selected\s+: no/)
  assert.match(result.text, /No usable BaseMind executable/)
})

test('skills:false and cliTool:false remove those surfaces without touching the relay', async (t) => {
  const ctx = createFakeContext()
  t.after(() => unload(ctx))
  apply(ctx, fakeSettings({ skills: false, cliTool: false }))

  await waitFor(() => ctx.tools.get('mcp__basemind__code') !== undefined, { label: 'the MCP tools' })
  assert.equal(ctx.tools.get('mcp__basemind__cli'), undefined)
  assert.equal(ctx.skillProviders.size, 0)
  const bootstrap = ctx.sections.find((entry) => entry.name === 'mcp:basemind:bootstrap')
  assert.ok(bootstrap, 'bootstrap is independent of the CLI switch')
  assert.doesNotMatch(bootstrap.text(), /mcp__basemind__cli/)
  assert.doesNotMatch(bootstrap.text(), /long-form playbook/, 'skills:false must not advertise the basemind skill')
})

test('the CLI tool runs the same binary as the relay', async (t) => {
  const ctx = createFakeContext()
  t.after(() => unload(ctx))
  apply(ctx, fakeSettings())
  await waitFor(() => ctx.tools.get('mcp__basemind__cli') !== undefined, { label: 'the CLI tool' })

  const result = await call(ctx, 'mcp__basemind__cli', { args: ['status'] })
  assert.equal(result.isError, false)
  assert.match(result.text, /fake-basemind status --root \./)
})

test('a new unapproved BaseMind major registers nothing but keeps /basemind-status usable', async (t) => {
  const ctx = createFakeContext()
  t.after(() => unload(ctx))
  // The launcher reports 0.34.0, so requiring major 1 refuses it.
  apply(ctx, fakeSettings({ approvedMajor: 1 }))
  await waitFor(() => ctx.warnings.some((message) => /startup failed/.test(message)), { label: 'the major gate' })

  assert.equal(ctx.tools.schemas().length, 0)
  assert.equal(ctx.skillProviders.size, 0)
  const command = ctx.commands.get('basemind-status')
  const result = await command.handler()
  assert.match(result.text, /NO \(approved major 1, found 0\)/)
})

/**
 * Record every relay this context spawns, in order, so a test can kill a specific one.
 * Discovery probes the launcher with `--version`; only a relay carries `serve`.
 * @param {object} ctx
 * @returns {Array<{ terminate: () => void, done: Promise<unknown> }>}
 */
function trackRelays(ctx) {
  const relays = []
  const spawn = ctx.subprocess.spawn
  ctx.subprocess.spawn = (spec) => {
    const handle = spawn(spec)
    if (isRelayArgv(spec.argv)) relays.push(handle)
    return handle
  }
  return relays
}

/**
 * True when one spawn argv starts a relay rather than the `--version` probe.
 *
 * The launcher shape differs by platform: a real executable is spawned as
 * `[launcher, 'serve', '--root', '.']`, while a Windows `.cmd` launcher is one
 * cmd.exe payload string `"… fake-basemind.cmd serve --root ."`. Both must count,
 * and neither platform's `--version` probe may.
 * @param {unknown} argv
 * @returns {boolean}
 */
function isRelayArgv(argv) {
  if (!Array.isArray(argv)) return false
  const parts = argv.map((part) => String(part))
  if (parts.some((part) => part.includes('--version'))) return false
  return parts.some((part) => part.includes('fake-basemind'))
}

test('relay detection matches every launcher shape and never the version probe', () => {
  assert.equal(isRelayArgv(['/usr/bin/fake-basemind.sh', 'serve', '--root', '.']), true, 'POSIX direct exec')
  assert.equal(isRelayArgv(['cmd.exe', '/d', '/s', '/c', 'C:\\x\\fake-basemind.cmd serve --root .']), true, 'Windows cmd wrapper')
  assert.equal(isRelayArgv(['C:\\x\\fake-basemind.cmd', 'serve', '--root', '.']), true, 'direct .cmd shape')
  assert.equal(isRelayArgv(['/usr/bin/fake-basemind.sh', '--version']), false, 'POSIX probe')
  assert.equal(isRelayArgv(['cmd.exe', '/d', '/s', '/c', 'C:\\x\\fake-basemind.cmd --version']), false, 'Windows probe')
  assert.equal(isRelayArgv(['node', 'server.mjs']), false)
  assert.equal(isRelayArgv(undefined), false)
})

test('a relay that closed on its own is replaced on the next call (F1)', async (t) => {
  const ctx = createFakeContext()
  t.after(() => unload(ctx))
  const relays = trackRelays(ctx)
  apply(ctx, fakeSettings())

  await waitFor(() => ctx.tools.get('mcp__basemind__admin') !== undefined, { label: 'tools to register' })
  assert.equal(relays.length, 1, 'one relay serves the workspace')
  const toolsBefore = ctx.tools.schemas().length

  const first = await call(ctx, 'mcp__basemind__admin', { mode: 'status' })
  assert.equal(JSON.parse(first.text).root, ROOT_A)

  // An unexpected exit: the pool used to keep the dead session, so every later call
  // failed until the whole harness was restarted.
  relays[0].terminate()
  await waitFor(() => ctx.warnings.some((line) => /relay for .* closed:/.test(line)), {
    label: 'the unexpected close to be observed',
  })

  const second = await call(ctx, 'mcp__basemind__admin', { mode: 'status' })
  assert.equal(JSON.parse(second.text).root, ROOT_A, 'the recovered relay serves the same root')
  assert.equal(relays.length, 2, 'the next call built exactly one replacement relay')
  assert.equal(ctx.tools.schemas().length, toolsBefore, 'the tool registry was not duplicated by the recovery')
})

test('two consecutive relay closures still recover (F1)', async (t) => {
  const ctx = createFakeContext()
  t.after(() => unload(ctx))
  const relays = trackRelays(ctx)
  apply(ctx, fakeSettings())

  await waitFor(() => ctx.tools.get('mcp__basemind__admin') !== undefined, { label: 'tools to register' })

  for (const round of [1, 2]) {
    const relay = relays.at(-1)
    assert.ok(relay, `round ${String(round)}: a relay is running`)
    relay.terminate()
    await waitFor(() => ctx.warnings.filter((line) => /relay for .* closed:/.test(line)).length >= round, {
      label: `round ${String(round)}: the unexpected close to be observed`,
    })
    const result = await call(ctx, 'mcp__basemind__admin', { mode: 'status' })
    assert.equal(JSON.parse(result.text).root, ROOT_A, `round ${String(round)}: the call succeeds on a fresh relay`)
  }
  assert.equal(relays.length, 3, 'one relay per closure plus the original')
})

test('failOnStartupError surfaces an unresolvable launcher from apply', async () => {
  const ctx = createFakeContext({ launchable: false })
  ctx.effect = (callback) => callback()
  ctx.cleanups = []
  await assert.rejects(
    async () => apply(ctx, fakeSettings({ failOnStartupError: true })),
    /was not found on PATH/,
  )
  await unload(ctx)
})

test('a Web server mounted before apply registers the Dashboard route family exactly once', async (t) => {
  const ctx = createFakeContext()
  t.after(() => unload(ctx))
  const server = ctx.provide('webServer', fakeWebServer())

  apply(ctx, fakeSettings({ dashboard: true }))
  await waitFor(() => server.registerCalls > 0, { label: 'the Dashboard route family' })

  // `apply` registers directly and the `ctx.inject` callback runs at the same
  // time; the `dashboardRegistered` guard is what keeps it to one family.
  assert.equal(server.registerCalls, DASHBOARD_ROUTE_PATHS.length)
  assert.deepEqual(server.routes.map((route) => route.path).sort(), DASHBOARD_ROUTE_PATHS)
  for (const route of server.routes) assert.equal(route.kind, 'exact')
  assert.deepEqual(
    ctx.warnings.filter((warning) => /Dashboard could not be registered/.test(warning)),
    [],
    'a resolved Web server must not fall into the failure path',
  )
})

test('a Web server that arrives after the row mounted still registers the Dashboard once', async (t) => {
  const ctx = createFakeContext()
  t.after(() => unload(ctx))
  apply(ctx, fakeSettings({ dashboard: true }))
  await waitFor(() => ctx.tools.get('mcp__basemind__code') !== undefined, { label: 'the MCP tools' })

  // The composition mounted no Web server: the plugin stayed passive instead of
  // failing, so the agent-facing surfaces are the only thing that came up.
  assert.equal(ctx.get('webServer'), undefined)

  const server = ctx.provide('webServer', fakeWebServer())
  await waitFor(() => server.registerCalls > 0, { label: 'the late Dashboard registration' })
  assert.equal(server.registerCalls, DASHBOARD_ROUTE_PATHS.length)

  // Mounting the same service again must not run the registration a second time.
  ctx.provide('webServer', server)
  assert.equal(server.registerCalls, DASHBOARD_ROUTE_PATHS.length)
})

test('without a Web server the Dashboard registers no route and leaves the agent surfaces intact', async (t) => {
  const ctx = createFakeContext()
  t.after(() => unload(ctx))
  apply(ctx, fakeSettings({ dashboard: true }))
  await waitFor(() => ctx.tools.get('mcp__basemind__code') !== undefined, { label: 'the MCP tools' })

  assert.equal(ctx.get('webServer'), undefined)
  assert.ok(ctx.tools.schemas().length > 0, 'the tools are registered')
  assert.deepEqual(
    ctx.warnings.filter((warning) => /Dashboard could not be registered/.test(warning)),
    [],
    'a headless composition degrades silently, with no warning',
  )
})

test('shutdown disposes the Dashboard routes before it terminates the relays', async (t) => {
  const events = []
  const ctx = createFakeContext()
  t.after(() => unload(ctx))
  // The version probe is a child of its own that the binary manager ends while it
  // is disposed; only the `serve` relay is the process the routes front.
  const argvByHandle = new Map()
  const spawn = ctx.subprocess.spawn.bind(ctx.subprocess)
  ctx.subprocess.spawn = (spec) => {
    const handle = spawn(spec)
    argvByHandle.set(handle, (spec.argv ?? []).join(' '))
    return handle
  }
  const server = ctx.provide('webServer', fakeWebServer(events))
  apply(ctx, fakeSettings({ dashboard: true }))

  await waitFor(() => ctx.tools.get('mcp__basemind__code') !== undefined, { label: 'the MCP tools and their relay' })
  assert.ok(server.registerCalls > 0, 'the route family is registered')

  const live = []
  for (const handle of ctx.spawned) {
    if ((argvByHandle.get(handle) ?? '').includes('--version')) continue
    const terminate = handle.terminate.bind(handle)
    handle.terminate = () => {
      events.push('relay:terminate')
      return terminate()
    }
    live.push(handle)
  }
  assert.ok(live.length >= 1, 'a live relay is running behind the routes')

  await unload(ctx)

  const terminateIndex = events.indexOf('relay:terminate')
  assert.ok(terminateIndex >= 0, 'shutdown terminated the relay')
  assert.equal(events.filter((event) => event === 'route:dispose').length, DASHBOARD_ROUTE_PATHS.length)
  assert.ok(
    events.lastIndexOf('route:dispose') < terminateIndex,
    'every Dashboard route is disposed before the relay it fronts is terminated: ' + JSON.stringify(events),
  )
  assert.equal(server.routes.length, 0, 'no route is left registered after shutdown')
})
test('the retired installer fields are migrated through the official config editor once', async (t) => {
  const ctx = createFakeContext()
  t.after(() => unload(ctx))
  const edits = []
  const row = { options: { id: 'dsh-basemind', name: 'dsh-basemind-plugin' } }
  ctx.provide('configEditor', {
    entries: () => [row],
    async edit(entry, change) {
      assert.equal(entry, row)
      edits.push(change(structuredClone({ binaryDownload: true, binaryPolicy: 'any', dashboard: true })))
    },
  })

  apply(ctx, fakeSettings({ binaryDownload: true, binaryPolicy: 'any' }))
  await waitFor(() => edits.length === 1, { label: 'the config migration' })
  assert.deepEqual(edits[0], { dashboard: true }, 'only the retired keys are removed')
  await waitFor(() => ctx.tools.get('mcp__basemind__code') !== undefined, { label: 'the relay tools' })
})

test('retired fields are reported as unavailable when no config editor exists', async (t) => {
  const ctx = createFakeContext()
  t.after(() => unload(ctx))
  apply(ctx, fakeSettings({ binaryDownload: true, binaryPolicy: 'any' }))
  await waitFor(() => ctx.tools.get('mcp__basemind__code') !== undefined, { label: 'the relay tools' })

  const command = ctx.commands.get('basemind-status')
  assert.ok(command)
  const result = await command.handler()
  assert.match(result.text, /config migration\s+: unavailable/)
  assert.match(result.text, /configEditor service is not available/)
  assert.match(result.text, /could not be removed/)
})

test('a clean config reports no migration problem when no editor exists', async (t) => {
  const ctx = createFakeContext()
  t.after(() => unload(ctx))
  apply(ctx, fakeSettings())
  await waitFor(() => ctx.tools.get('mcp__basemind__code') !== undefined, { label: 'the relay tools' })

  const result = await ctx.commands.get('basemind-status').handler()
  assert.doesNotMatch(result.text, /config migration/)
  assert.doesNotMatch(result.text, /could not be removed/)
})
