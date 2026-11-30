/**
 * The SemVer-major trust gate.
 *
 * BaseMind is not version-pinned: any locally installed executable may serve this
 * plugin, and a 0.x minor bump never needs human action. A new SemVer major is a
 * different promise about the protocol, so it runs only after a human approved that
 * exact major. The approved major is persisted configuration (`approvedMajor`); the
 * plugin never writes it on its own, and an unreadable value falls back to the
 * initial baseline instead of widening access.
 *
 * @module dsh-basemind-plugin/lib/binary/gate
 */

/** Major that is trusted without any human confirmation (BaseMind 0.x). */
export const INITIAL_APPROVED_MAJOR = 0

/**
 * Read a persisted approved major defensively.
 * @param {unknown} value
 * @returns {number} a non-negative integer, or {@link INITIAL_APPROVED_MAJOR}.
 */
export function readApprovedMajor(value) {
  if (typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value) && value >= 0) {
    return value
  }
  return INITIAL_APPROVED_MAJOR
}

/** @param {unknown} value @returns {boolean} true for a non-negative integer. */
function isValidPart(value) {
  return typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value) && value >= 0
}

/**
 * A parsed version is only usable when its whole numeric triple is valid: a
 * partial or corrupt parse must never be trusted just because `major` is a number.
 * @param {unknown} parsed
 * @returns {number|undefined}
 */
function majorOf(parsed) {
  if (parsed === null || typeof parsed !== 'object') return undefined
  const record = /** @type {Record<string, unknown>} */ (parsed)
  if (!isValidPart(record.major) || !isValidPart(record.minor) || !isValidPart(record.patch)) return undefined
  return /** @type {number} */ (record.major)
}

/**
 * Decide whether one parsed BaseMind version may run.
 *
 * The result is deliberately explicit: `allowed` is false for anything the caller
 * could not parse, so a version string that cannot be understood never bypasses the
 * gate.
 *
 * @param {{ parsed?: unknown, approvedMajor?: unknown }} [input]
 * @returns {{ allowed: boolean, major: number|undefined, approvedMajor: number, reason: string }}
 */
export function decideMajor(input) {
  const source = input !== null && typeof input === 'object' ? input : {}
  const approvedMajor = readApprovedMajor(source.approvedMajor)
  const major = majorOf(source.parsed)

  if (major === undefined) {
    return { allowed: false, major: undefined, approvedMajor, reason: 'the BaseMind version could not be parsed, so no major can be trusted' }
  }
  if (major === approvedMajor) {
    return { allowed: true, major, approvedMajor, reason: 'match' }
  }
  return {
    allowed: false,
    major,
    approvedMajor,
    reason:
      `BaseMind major ${String(major)} is not approved on this machine (approved major: ${String(approvedMajor)}); ` +
      `set approvedMajor: ${String(major)} in the dsh-basemind row config after a human review, then restart DSH`,
  }
}
