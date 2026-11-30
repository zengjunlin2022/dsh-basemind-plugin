/**
 * One-time migration of this plugin's own row config.
 *
 * v0.2.3 stopped installing, downloading and pinning BaseMind, so five row fields
 * lost every meaning they had. They are inert (unknown fields are ignored), but a
 * stale `binaryDownload: true` in a profile keeps advertising an installer that no
 * longer exists. This module removes exactly those keys and nothing else.
 *
 * It writes through DSH's official configuration editor (`ctx.configEditor.edit`),
 * which validates the candidate, preserves YAML comments outside replaced values,
 * holds the profile lock, writes atomically and restores the previous document when
 * reconciliation fails. That transaction *is* the backup: if the write or the reload
 * fails, the original file is what remains on disk. No second copy of a file that may
 * contain credentials is written.
 *
 * The migration is idempotent and fail-open: a missing editor, a missing row or a
 * refused write leaves the file untouched, logs one line and lets the plugin run.
 *
 * @module dsh-basemind-plugin/lib/config-migration
 */

import { DEPRECATED_FIELDS } from './config.js'

/** Row id the bundle inserts. */
const ROW_ID = 'dsh-basemind'

/** Package name of this plugin, used to disambiguate the row. */
const ROW_NAME = 'dsh-basemind-plugin'

/** @param {unknown} value @returns {boolean} true for object literals only. */
function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

/** @param {unknown} error @returns {string} */
function message(error) {
  return error instanceof Error ? error.message : String(error)
}

/**
 * The pure plan for one row config.
 * @param {unknown} current
 * @returns {{ changed: boolean, removed: string[], next: Record<string, unknown> }}
 */
export function planRowMigration(current) {
  const row = isPlainObject(current) ? { ...current } : {}
  const removed = []
  for (const field of DEPRECATED_FIELDS) {
    if (!Object.hasOwn(row, field)) continue
    Reflect.deleteProperty(row, field)
    removed.push(field)
  }
  return { changed: removed.length > 0, removed, next: row }
}

/**
 * True when one row config still carries a retired field.
 * @param {unknown} current
 * @returns {boolean}
 */
export function hasDeprecatedFields(current) {
  if (!isPlainObject(current)) return false
  return DEPRECATED_FIELDS.some((field) => Object.hasOwn(current, field))
}

/**
 * Find this plugin's own profile row among the editor's addressable entries.
 * @param {unknown} editor
 * @returns {any|undefined}
 */
function findRow(editor) {
  if (typeof editor?.entries !== 'function') return undefined
  let entries
  try {
    entries = editor.entries()
  } catch {
    return undefined
  }
  if (!Array.isArray(entries)) return undefined
  return (
    entries.find((entry) => entry?.options?.id === ROW_ID && entry?.options?.name === ROW_NAME) ??
    entries.find((entry) => entry?.options?.id === ROW_ID) ??
    entries.find((entry) => entry?.options?.name === ROW_NAME)
  )
}

/**
 * Remove the retired fields from this plugin's row, once.
 *
 * Never throws: every failure is reported as a result and logged at most once, so a
 * stale profile can never stop DSH from starting.
 *
 * @param {{ configEditor?: any, config?: object, logger?: any }} [options]
 * @returns {Promise<{ ok: boolean, status: 'clean'|'migrated'|'unavailable'|'failed',
 *                     removed?: string[], reason?: string }>}
 */
export async function migrateRowConfig(options) {
  const input = isPlainObject(options) ? options : {}
  const logger = input.logger
  const editor = input.configEditor

  const edited = hasDeprecatedFields(input.config)
  if (!edited) return { ok: true, status: 'clean' }

  if (editor === undefined || editor === null || typeof editor.edit !== 'function') {
    return {
      ok: false,
      status: 'unavailable',
      reason:
        'the DSH configEditor service is not available, so the retired dsh-basemind fields were left in place; ' +
        'remove ' + DEPRECATED_FIELDS.join(', ') + ' from the row config by hand',
    }
  }

  const entry = findRow(editor)
  if (entry === undefined) {
    return {
      ok: false,
      status: 'unavailable',
      reason: 'this plugin\u2019s own profile row was not addressable, so the retired fields were left in place',
    }
  }

  let removed = []
  try {
    await editor.edit(entry, (current) => {
      const plan = planRowMigration(current)
      removed = plan.removed
      return plan.next
    })
  } catch (error) {
    logger?.warn?.('[dsh-basemind-plugin] config migration failed; the profile patch was left unchanged: ' + message(error))
    return { ok: false, status: 'failed', reason: message(error) }
  }

  if (removed.length === 0) return { ok: true, status: 'clean' }
  logger?.info?.('[dsh-basemind-plugin] removed retired config fields: ' + removed.join(', '))
  return { ok: true, status: 'migrated', removed }
}
