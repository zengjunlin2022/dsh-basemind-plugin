/**
 * Human-readable BaseMind status snapshot for `/basemind-status` and Diagnostics.
 *
 * The snapshot is deterministic plain text: no ANSI, no timestamps, no environment
 * values and no probing of its own. The only asynchronous step is the bounded first
 * discovery read (`discovery.ensureStatus()`), so a hanging `--version` probe can
 * never block the command for longer than that budget.
 *
 * It describes the state the caller actually owns — selected binary, version,
 * approved major, MCP tool availability, CLI tool and Dashboard registration — and
 * never invents a capability that was not observed.
 *
 * @module dsh-basemind-plugin/lib/status
 */

import pkg from '../package.json' with { type: 'json' }
import { INITIAL_APPROVED_MAJOR } from './binary/gate.js'
import { INSTALL_URL } from './binary/discovery.js'

/** Upper bound for the optional first discovery read triggered by the command. */
const PROBE_BUDGET_MS = 5000

/** Hard maximum width of one rendered line. */
const MAX_LINE = 100

/** Width of the padded label column. */
const LABEL_WIDTH = 17

/** Control characters that must never reach the terminal. */
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g

/** KEY=value / TOKEN: value fragments that could leak a credential. */
const SECRET_ASSIGNMENT = /(KEY|TOKEN|PASSWORD|SECRET)(\s*[=:]\s*)\S+/gi

/** ?token=value fragments that could leak a credential. */
const SECRET_QUERY = /([?&](?:key|token|password|secret)=)[^&\s]+/gi

/** @param {unknown} value @returns {boolean} true for object literals only. */
function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

/** @param {unknown} error @returns {string} a short message for a thrown value. */
function describe(error) {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Make a dynamic value safe for one rendered line: drop control characters,
 * redact credential-looking fragments, collapse whitespace and trim.
 * @param {unknown} value
 * @returns {string}
 */
function sanitize(value) {
  if (typeof value !== 'string') return ''
  return value
    .replace(CONTROL_CHARS, ' ')
    .replace(SECRET_ASSIGNMENT, '$1$2<redacted>')
    .replace(SECRET_QUERY, '$1<redacted>')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * @param {string} label
 * @param {string} value
 * @param {{ keepTail?: boolean }} [options]
 * @returns {string} one report line, never wider than MAX_LINE.
 */
function formatLine(label, value, options) {
  const keepTail = options !== undefined && options.keepTail === true
  const prefix = '  ' + label.padEnd(LABEL_WIDTH) + ': '
  const room = Math.max(8, MAX_LINE - prefix.length)
  const text = String(value === undefined || value === null ? '' : value)
  let fitted
  if (text.length <= room) fitted = text
  else if (keepTail) fitted = '...' + text.slice(text.length - (room - 3))
  else fitted = text.slice(0, room - 3) + '...'
  return prefix + fitted
}

/**
 * Shorten a long path while keeping both its head and its tail.
 * @param {string} value
 * @param {number} max
 * @returns {string}
 */
function shortenPath(value, max) {
  if (value.length <= max) return value
  const head = Math.max(8, Math.floor((max - 3) / 3))
  const tail = Math.max(4, max - 3 - head)
  return value.slice(0, head) + '...' + value.slice(value.length - tail)
}

/**
 * Final safety net: every line stays within MAX_LINE characters.
 * @param {string[]} lines
 * @returns {string[]}
 */
function fitLines(lines) {
  return lines.map((line) => (line.length <= MAX_LINE ? line : line.slice(0, MAX_LINE - 3) + '...'))
}

/** @param {unknown} value @returns {number} an approved major, defaulting to the baseline. */
function approvedMajorOf(value) {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) return value
  return INITIAL_APPROVED_MAJOR
}

/** @param {unknown} value @returns {string|undefined} a non-empty diagnostic string. */
function textOf(value) {
  const cleaned = sanitize(value)
  return cleaned === '' ? undefined : cleaned
}

/**
 * Read the discovery snapshot, bounded, without ever throwing.
 * @param {unknown} discovery
 * @returns {Promise<Record<string, any>>}
 */
async function readSnapshot(discovery) {
  if (discovery === null || typeof discovery !== 'object') return {}
  try {
    if (typeof discovery.ensureStatus === 'function') {
      /** @type {NodeJS.Timeout|undefined} */
      let timer
      const timeout = new Promise((resolve) => {
        timer = setTimeout(() => resolve(undefined), PROBE_BUDGET_MS)
        timer.unref?.()
      })
      try {
        const value = await Promise.race([discovery.ensureStatus({ timeoutMs: PROBE_BUDGET_MS }), timeout])
        if (isPlainObject(value)) return value
      } finally {
        if (timer !== undefined) clearTimeout(timer)
      }
    }
    if (typeof discovery.status === 'function') {
      const value = await discovery.status()
      return isPlainObject(value) ? value : {}
    }
  } catch (error) {
    return { reason: 'the status probe did not finish: ' + describe(error) }
  }
  return {}
}

/**
 * Normalize the caller's observed surfaces.
 * @param {unknown} value
 * @returns {{ ready: boolean, count: number|undefined, reason: string|undefined }}
 */
function toolsOf(value) {
  const record = isPlainObject(value) ? value : {}
  return {
    ready: record.ready === true,
    count: Number.isFinite(record.count) ? Number(record.count) : undefined,
    reason: textOf(record.reason),
  }
}

/**
 * Build a status report from the binary discovery and the plugin's own state.
 *
 * Never throws. Missing or unreadable inputs render as `unknown` rather than as a
 * reassuring zero.
 *
 * @param {{ discovery?: object, config?: object, tools?: object,
 *           cliTool?: { registered?: boolean }, dashboard?: { registered?: boolean },
 *           skills?: { registered?: boolean }, migration?: object }} [options]
 * @returns {Promise<Record<string, any>>} the report, including lines.
 */
export async function statusReport(options) {
  const input = isPlainObject(options) ? options : {}
  const config = isPlainObject(input.config) ? input.config : {}
  const approvedMajor = approvedMajorOf(config.approvedMajor)
  const snapshot = await readSnapshot(input.discovery)
  const tools = toolsOf(input.tools)

  const source = textOf(snapshot.source)
  const path = textOf(snapshot.path)
  const version = textOf(snapshot.version)
  const major = Number.isFinite(snapshot.major) ? Number(snapshot.major) : undefined
  const selected = snapshot.selected === true && path !== undefined
  const allowed = selected && major !== undefined && major === approvedMajor
  const reason = textOf(snapshot.reason)
  const hint = textOf(snapshot.hint)

  const toolState = tools.ready
    ? { state: 'ready', label: 'ready' + (tools.count === undefined ? '' : ' - ' + String(tools.count) + ' tools registered') }
    : { state: 'unavailable', label: 'unavailable' + (tools.reason === undefined ? '' : ' - ' + tools.reason) }

  const cliEnabled = config.cliTool !== false
  const cliRegistered = isPlainObject(input.cliTool) && input.cliTool.registered === true
  const cliState = !cliEnabled
    ? { state: 'disabled', label: 'disabled (cliTool=false)' }
    : cliRegistered
      ? { state: 'available', label: 'registered' }
      : { state: 'unavailable', label: 'not registered (no usable binary yet)' }

  const dashboardEnabled = config.dashboard !== false
  const dashboardRegistered = isPlainObject(input.dashboard) && input.dashboard.registered === true
  const dashboardState = !dashboardEnabled
    ? { state: 'disabled', label: 'disabled (dashboard=false)' }
    : dashboardRegistered
      ? { state: 'registered', label: 'registered' }
      : { state: 'unavailable', label: 'not registered (no web server or an error was logged)' }

  // A configured surface is not an available one: only a real registration counts.
  const skillsRegistered = isPlainObject(input.skills) && input.skills.registered === true
  const skillsState = config.skills === false
    ? 'disabled'
    : skillsRegistered
      ? 'enabled'
      : 'unavailable (not registered)'

  const migration = isPlainObject(input.migration) ? input.migration : undefined
  const migrationProblem = migration !== undefined && (migration.status === 'unavailable' || migration.status === 'failed')

  const report = {
    pluginVersion: isPlainObject(pkg) && typeof pkg.version === 'string' ? pkg.version : 'unknown',
    selected,
    source,
    path,
    version,
    major,
    approvedMajor,
    allowed,
    reason,
    hint,
    tools: toolState,
    cli: cliState,
    dashboard: dashboardState,
    skills: skillsState,
    migration: migration === undefined
      ? undefined
      : {
        status: migration.status,
        reason: textOf(migration.reason),
        removed: Array.isArray(migration.removed) ? migration.removed : [],
      },
    migrationProblem,
  }
  return Object.assign(report, { lines: buildLines(report) })
}

/**
 * Actionable guidance for the current state.
 * @param {ReturnType<typeof buildLines> extends never ? never : Record<string, any>} report
 * @returns {string[]}
 */
function guidance(report) {
  const install = INSTALL_URL

  if (report.hint === 'migrate') {
    return [
      '- The configured executable belongs to the retired managed cache, which this',
      '  plugin no longer downloads into or runs.',
      '- Install BaseMind from ' + install,
      '- then point `command` (or BASEMIND_BIN) at that executable and restart DSH.',
      '- The old cache directory is left untouched; delete it yourself if you wish.',
    ]
  }

  if (report.hint === 'approve-major') {
    return [
      '- This BaseMind major is new. Review it first, then set the row config',
      '    approvedMajor: ' + String(report.major ?? '<major>'),
      '  in the dsh-basemind row of your profile patch and restart DSH.',
      '- The plugin never approves a major on its own.',
    ]
  }

  if (!report.selected) {
    return [
      '- No usable BaseMind executable was found.',
      '- Install BaseMind: ' + install,
      '- then set `command` or BASEMIND_BIN to that executable, and restart DSH.',
      '- This plugin never downloads or installs BaseMind.',
    ]
  }

  if (report.allowed !== true) {
    return [
      '- The selected BaseMind version could not be verified, so no BaseMind',
      '  execution surface is enabled.',
      '- Run `basemind --version` yourself to confirm the executable is intact.',
    ]
  }

  if (!isPlainObject(report.tools) || report.tools.state !== 'ready') {
    return [
      '- BaseMind is available but its MCP relay is not serving tools yet.',
      '- Retry in a moment; if it persists, restart DSH and check the plugin log.',
    ]
  }

  return ['- No action needed: BaseMind is available and its tools are registered.']
}

/**
 * Render the normalized report into lines.
 * @param {Record<string, any>} report
 * @returns {string[]}
 */
function buildLines(rawReport) {
  const report = isPlainObject(rawReport) ? rawReport : {}
  const tools = isPlainObject(report.tools) ? report.tools : { state: 'unavailable', label: 'unknown' }
  const cli = isPlainObject(report.cli) ? report.cli : { state: 'unavailable', label: 'unknown' }
  const dashboard = isPlainObject(report.dashboard) ? report.dashboard : { state: 'unavailable', label: 'unknown' }
  const lines = []
  lines.push('BaseMind status - dsh-basemind-plugin ' + String(report.pluginVersion))
  lines.push(formatLine('selected', report.selected ? 'yes' : 'no'))
  lines.push(formatLine('binary source', report.source ?? '(none)'))
  if (report.path !== undefined) lines.push(formatLine('binary path', shortenPath(report.path, 78), { keepTail: true }))
  lines.push(formatLine('version', report.version ?? '(none)'))
  lines.push(
    formatLine(
      'major approved',
      report.major === undefined
        ? 'unknown (approved major ' + String(report.approvedMajor) + ')'
        : (report.allowed ? 'yes' : 'NO') + ' (approved major ' + String(report.approvedMajor) + ', found ' + String(report.major) + ')',
    ),
  )
  if (report.reason !== undefined && report.reason !== 'match') {
    lines.push(formatLine('reason', report.reason))
  }
  lines.push(formatLine('MCP tools', tools.label))
  lines.push(formatLine('CLI tool', cli.label))
  lines.push(formatLine('Dashboard', dashboard.label))
  lines.push(formatLine('skills', report.skills))
  if (report.migration?.status === 'migrated') {
    lines.push(formatLine('config migration', 'removed ' + String((report.migration.removed ?? []).length) + ' retired field(s)'))
  }
  if (report.migrationProblem === true) {
    lines.push(formatLine('config migration', String(report.migration?.status) + ' - ' + String(report.migration?.reason ?? '')))
  }
  lines.push('')
  lines.push('  What to do:')
  for (const bullet of guidance(report)) lines.push('    ' + bullet)
  if (report.migrationProblem === true) {
    lines.push('    - The retired BaseMind installer fields could not be removed from the')
    lines.push('      dsh-basemind row config; ' + (report.migration?.reason !== undefined ? String(report.migration.reason) : 'see the plugin log.'))
  }
  if (tools.state !== 'ready') {
    lines.push('  BaseMind tools are not registered while the state above is unavailable.')
  }
  return fitLines(lines)
}

/**
 * Render a report as plain text. Pure: the same report always yields the same
 * string. Falls back to rendering the fields when lines is missing.
 * @param {unknown} report
 * @returns {string}
 */
export function renderStatus(report) {
  if (isPlainObject(report) && Array.isArray(report.lines)) {
    return report.lines.map((line) => String(line)).join('\n')
  }
  return buildLines(isPlainObject(report) ? report : {}).join('\n')
}
