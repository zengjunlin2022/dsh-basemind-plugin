import assert from 'node:assert/strict'
import test from 'node:test'

import { statusReport, renderStatus } from '../lib/status.js'

/** A discovery double; `snapshot` is what status() would report. */
function fakeDiscovery(snapshot, { hang = false, calls } = {}) {
  return {
    async ensureStatus() {
      calls?.push('ensureStatus')
      if (hang) return new Promise(() => {})
      return snapshot
    },
    async status() {
      calls?.push('status')
      return snapshot
    },
  }
}

function selectedSnapshot(extra = {}) {
  return {
    selected: true,
    ok: true,
    source: 'path',
    path: '/opt/basemind/basemind',
    version: '0.34.0',
    major: 0,
    approvedMajor: 0,
    reason: 'match',
    ...extra,
  }
}

test('a selected, approved binary with ready tools says no action is needed', async () => {
  const report = await statusReport({
    discovery: fakeDiscovery(selectedSnapshot()),
    config: { approvedMajor: 0, cliTool: true, dashboard: true, skills: true },
    tools: { ready: true, count: 15 },
    cliTool: { registered: true },
    dashboard: { registered: true },
  })
  assert.equal(report.selected, true)
  assert.equal(report.allowed, true)
  assert.equal(report.source, 'path')
  assert.equal(report.version, '0.34.0')
  assert.equal(report.tools.state, 'ready')
  assert.equal(report.cli.state, 'available')
  assert.equal(report.dashboard.state, 'registered')
  const text = report.lines.join('\n')
  assert.match(text, /No action needed/)
  assert.match(text, /0\.34\.0/)
  assert.match(text, /MCP tools\s+: ready - 15 tools registered/)
})

test('a missing binary gives the official install page and never claims it can download', async () => {
  const report = await statusReport({
    discovery: fakeDiscovery({ selected: false, approvedMajor: 0, reason: 'the BaseMind executable "basemind" could not be resolved: ENOENT', hint: 'install' }),
    config: {},
    tools: { ready: false, reason: 'the binary is unavailable' },
  })
  assert.equal(report.selected, false)
  const text = report.lines.join('\n')
  assert.match(text, /https:\/\/basemind\.ai\/start\/introduction\//)
  assert.match(text, /never downloads or installs BaseMind/)
  assert.doesNotMatch(text, /binaryDownload/)
})

test('a binary in the retired managed cache explains the migration', async () => {
  const report = await statusReport({
    discovery: fakeDiscovery({
      selected: false,
      reason: 'the selected executable lives in the retired managed cache (C:\\x\\)',
      hint: 'migrate',
    }),
    config: {},
    tools: { ready: false },
  })
  const text = report.lines.join('\n')
  assert.match(text, /retired managed cache/)
  assert.match(text, /left untouched/)
})

test('an unapproved major is reported as blocked and names the exact config value', async () => {
  const report = await statusReport({
    discovery: fakeDiscovery({
      selected: true,
      ok: false,
      source: 'path',
      path: '/opt/basemind/basemind',
      version: '1.0.0',
      major: 1,
      approvedMajor: 0,
      reason: 'BaseMind major 1 is not approved on this machine (approved major: 0)',
      hint: 'approve-major',
    }),
    config: { approvedMajor: 0 },
    tools: { ready: false },
  })
  assert.equal(report.selected, true)
  assert.equal(report.allowed, false)
  const text = report.lines.join('\n')
  assert.match(text, /NO \(approved major 0, found 1\)/)
  assert.match(text, /approvedMajor: 1/)
  assert.match(text, /never approves a major on its own/)
})

test('the CLI and Dashboard lines follow the switches, not a guess', async () => {
  const disabled = await statusReport({
    discovery: fakeDiscovery(selectedSnapshot()),
    config: { cliTool: false, dashboard: false },
    tools: { ready: true, count: 3 },
  })
  assert.equal(disabled.cli.state, 'disabled')
  assert.equal(disabled.dashboard.state, 'disabled')
  assert.match(disabled.lines.join('\n'), /cliTool=false/)
  assert.match(disabled.lines.join('\n'), /dashboard=false/)

  const notRegistered = await statusReport({
    discovery: fakeDiscovery(selectedSnapshot()),
    config: {},
    tools: { ready: false },
  })
  assert.equal(notRegistered.cli.state, 'unavailable')
  assert.equal(notRegistered.dashboard.state, 'unavailable')
})

test('a hung first read is bounded and still renders a report', async () => {
  const started = Date.now()
  const report = await statusReport({
    discovery: fakeDiscovery(undefined, { hang: true }),
    config: {},
    tools: { ready: false },
  })
  assert.ok(Date.now() - started < 8000, 'the status read is bounded')
  assert.equal(report.selected, false)
  assert.match(report.lines.join('\n'), /No usable BaseMind executable/)
})

test('a discovery that throws is reported, never propagated', async () => {
  const report = await statusReport({
    discovery: {
      ensureStatus() {
        throw new Error('boom')
      },
    },
    config: {},
    tools: { ready: false },
  })
  assert.equal(report.selected, false)
})

test('rendering is deterministic, ANSI-free and at most 100 columns per line', async () => {
  const report = await statusReport({
    discovery: fakeDiscovery(selectedSnapshot({ path: '/very/long/' + 'segment/'.repeat(20) + 'basemind' })),
    config: { approvedMajor: 0 },
    tools: { ready: true, count: 15 },
    cliTool: { registered: true },
    dashboard: { registered: true },
  })
  const first = renderStatus(report)
  assert.equal(renderStatus(report), first)
  assert.equal(/\u001B\[/.test(first), false)
  for (const line of first.split('\n')) assert.ok(line.length <= 100, line)
})

test('credential-looking fragments in dynamic values are redacted', async () => {
  const report = await statusReport({
    discovery: fakeDiscovery(selectedSnapshot({ path: '/opt/basemind?token=secretvalue' })),
    config: {},
    tools: { ready: true, count: 1 },
  })
  const text = renderStatus(report)
  assert.equal(text.includes('secretvalue'), false)
  assert.match(text, /<redacted>/)
})

test('renderStatus falls back to rendering a snapshot without precomputed lines', () => {
  const text = renderStatus({ pluginVersion: '0.2.3', selected: false, approvedMajor: 0 })
  assert.match(text, /dsh-basemind-plugin 0\.2\.3/)
  assert.match(text, /selected\s+: no/)
})

test('skills are only enabled when they were actually registered', async () => {
  const registered = await statusReport({
    discovery: fakeDiscovery(selectedSnapshot()),
    config: { skills: true },
    tools: { ready: true, count: 1 },
    skills: { registered: true },
  })
  assert.equal(registered.skills, 'enabled')

  const notRegistered = await statusReport({
    discovery: fakeDiscovery(selectedSnapshot()),
    config: { skills: true },
    tools: { ready: true, count: 1 },
    skills: { registered: false },
  })
  assert.match(notRegistered.skills, /unavailable/)
  assert.match(notRegistered.lines.join('\n'), /skills\s+: unavailable \(not registered\)/)

  const disabled = await statusReport({
    discovery: fakeDiscovery(selectedSnapshot()),
    config: { skills: false },
    tools: { ready: true, count: 1 },
    skills: { registered: true },
  })
  assert.equal(disabled.skills, 'disabled')
})

test('a failed config migration is reported with its reason', async () => {
  const report = await statusReport({
    discovery: fakeDiscovery(selectedSnapshot()),
    config: {},
    tools: { ready: true, count: 1 },
    migration: { ok: false, status: 'unavailable', reason: 'the DSH configEditor service is not available' },
  })
  assert.equal(report.migrationProblem, true)
  const text = report.lines.join('\n')
  assert.match(text, /config migration\s+: unavailable/)
  assert.match(text, /configEditor service is not available/)
  assert.match(text, /could not be removed/)
})

test('a successful migration is summarised and never looks like a problem', async () => {
  const report = await statusReport({
    discovery: fakeDiscovery(selectedSnapshot()),
    config: {},
    tools: { ready: true, count: 1 },
    migration: { ok: true, status: 'migrated', removed: ['binaryDownload', 'binaryPolicy'] },
  })
  assert.equal(report.migrationProblem, false)
  const text = report.lines.join('\n')
  assert.match(text, /config migration\s+: removed 2 retired field\(s\)/)
  assert.doesNotMatch(text, /could not be removed/)
})

test('an approved major is read defensively: an invalid value falls back to the baseline', async () => {
  const report = await statusReport({
    discovery: fakeDiscovery(selectedSnapshot({ major: 1, approvedMajor: 1 })),
    config: { approvedMajor: 'one' },
    tools: { ready: false },
  })
  assert.equal(report.approvedMajor, 0)
  assert.equal(report.allowed, false)
})
