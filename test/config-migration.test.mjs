import assert from 'node:assert/strict'
import test from 'node:test'

import { DEPRECATED_FIELDS } from '../lib/config.js'
import { planRowMigration, migrateRowConfig } from '../lib/config-migration.js'

/** Build a fake configEditor whose store is one row config. */
function fakeEditor({ row = { env: { A: '1' } }, id = 'dsh-basemind', name = 'dsh-basemind-plugin', fail = false, missing = false } = {}) {
  const state = { row: structuredClone(row), edits: 0, entry: { options: { id, name } }, missing }
  return {
    state,
    entries() {
      return state.missing ? [] : [state.entry]
    },
    async edit(entry, change) {
      assert.equal(entry, state.entry, 'edit must receive the discovered entry')
      if (fail) throw new Error('editor refused the write')
      state.edits += 1
      state.row = change(structuredClone(state.row), {})
    },
  }
}

test('a config without retired fields is clean and is never written', async () => {
  const editor = fakeEditor({ row: { env: { A: '1' }, dashboard: false } })
  const result = await migrateRowConfig({ configEditor: editor })
  assert.equal(result.ok, true)
  assert.equal(result.status, 'clean')
  assert.equal(editor.state.edits, 0)
  assert.deepEqual(editor.state.row, { env: { A: '1' }, dashboard: false })
})

test('retired fields are removed while supported and unknown fields survive', async () => {
  const row = {
    command: '/opt/basemind',
    coldStartTimeoutMs: 3000,
    dashboard: false,
    dashboardHistory: true,
    skills: false,
    cliTool: true,
    bootstrap: true,
    futureField: { keep: true },
    env: { BASEMIND_DATA_HOME: '/tmp/data' },
  }
  for (const field of DEPRECATED_FIELDS) row[field] = 'retired'
  const editor = fakeEditor({ row })

  const result = await migrateRowConfig({ configEditor: editor, config: row })
  assert.equal(result.status, 'migrated')
  assert.deepEqual([...result.removed].sort(), [...DEPRECATED_FIELDS].sort())
  assert.equal(editor.state.edits, 1)
  for (const field of DEPRECATED_FIELDS) {
    assert.equal(Object.hasOwn(editor.state.row, field), false, `${field} must be gone`)
  }
  assert.equal(editor.state.row.command, '/opt/basemind')
  assert.equal(editor.state.row.coldStartTimeoutMs, 3000)
  assert.equal(editor.state.row.dashboard, false)
  assert.deepEqual(editor.state.row.futureField, { keep: true })
  assert.deepEqual(editor.state.row.env, { BASEMIND_DATA_HOME: '/tmp/data' })
})

test('a second migration is a no-op', async () => {
  const editor = fakeEditor({ row: { binaryDownload: true, dashboard: true } })
  assert.equal((await migrateRowConfig({ configEditor: editor, config: editor.state.row })).status, 'migrated')
  const again = await migrateRowConfig({ configEditor: editor, config: editor.state.row })
  assert.equal(again.status, 'clean')
  assert.equal(editor.state.edits, 1)
})

test('without the official config editor nothing is written and the state is reported', async () => {
  const result = await migrateRowConfig({ configEditor: undefined, config: { binaryDownload: false } })
  assert.equal(result.ok, false)
  assert.equal(result.status, 'unavailable')
  assert.match(result.reason, /configEditor/)
})

test('an editor that cannot find this row reports unavailable instead of guessing', async () => {
  const editor = fakeEditor({ row: { binaryPolicy: 'any' }, missing: true })
  const result = await migrateRowConfig({ configEditor: editor, config: { binaryPolicy: 'any' } })
  assert.equal(result.ok, false)
  assert.equal(result.status, 'unavailable')
  assert.equal(editor.state.edits, 0)
})

test('a failing editor is reported and never propagates out of plugin startup', async () => {
  const editor = fakeEditor({ row: { binaryDownload: true }, fail: true })
  const logger = { warnings: [], warn(message) { this.warnings.push(String(message)) } }
  const result = await migrateRowConfig({ configEditor: editor, config: { binaryDownload: true }, logger })
  assert.equal(result.ok, false)
  assert.equal(result.status, 'failed')
  assert.match(result.reason, /refused/)
  assert.equal(editor.state.edits, 0)
  assert.equal(logger.warnings.length, 1)
  assert.ok(logger.warnings[0].includes('editor refused'))
})

test('planRowMigration names exactly the retired keys it would remove', () => {
  const plan = planRowMigration({ binaryDownload: true, binaryPolicy: 'exact', dashboard: true })
  assert.equal(plan.changed, true)
  assert.deepEqual([...plan.removed].sort(), ['binaryDownload', 'binaryPolicy'])
  assert.deepEqual(plan.next, { dashboard: true })
  assert.equal(planRowMigration({ dashboard: true }).changed, false)
})

test('the row is located by id and name, and an unrelated row is never edited', async () => {
  const unrelated = { options: { id: 'other-plugin', name: 'other' } }
  const ours = { options: { id: 'dsh-basemind', name: 'dsh-basemind-plugin' } }
  let edited = 0
  const editor = {
    entries() {
      return [unrelated, ours]
    },
    async edit(entry) {
      edited += 1
      assert.equal(entry, ours)
    },
  }
  await migrateRowConfig({ configEditor: editor, config: { binaryDownload: false } })
  assert.equal(edited, 1)
})
