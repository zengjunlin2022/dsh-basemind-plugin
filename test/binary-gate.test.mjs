import assert from 'node:assert/strict'
import test from 'node:test'

import { INITIAL_APPROVED_MAJOR, decideMajor } from '../lib/binary/gate.js'

/** A parsed version as lib/binary/probe.js reports it. */
function version(major, minor = 0, patch = 0) {
  return { raw: `${String(major)}.${String(minor)}.${String(patch)}`, major, minor, patch }
}

test('the initial trust baseline is major 0', () => {
  assert.equal(INITIAL_APPROVED_MAJOR, 0)
})

test('a 0.x version is allowed under the initial baseline', () => {
  const verdict = decideMajor({ parsed: version(0, 34, 0), approvedMajor: 0 })
  assert.equal(verdict.allowed, true)
  assert.equal(verdict.major, 0)
  assert.equal(verdict.reason, 'match')
})

test('a 0.x patch bump needs no confirmation', () => {
  assert.equal(decideMajor({ parsed: version(0, 35, 1), approvedMajor: 0 }).allowed, true)
})

test('the first major 1 blocks until it is approved', () => {
  const verdict = decideMajor({ parsed: version(1, 0, 0), approvedMajor: 0 })
  assert.equal(verdict.allowed, false)
  assert.equal(verdict.major, 1)
  assert.match(verdict.reason, /major 1/)
  assert.match(verdict.reason, /approvedMajor/)
})

test('an approved major 1 allows 1.x', () => {
  assert.equal(decideMajor({ parsed: version(1, 4, 2), approvedMajor: 1 }).allowed, true)
})

test('a different major than the approved one is blocked in both directions', () => {
  assert.equal(decideMajor({ parsed: version(2, 0, 0), approvedMajor: 1 }).allowed, false)
  assert.equal(decideMajor({ parsed: version(0, 34, 0), approvedMajor: 1 }).allowed, false)
})

test('an unparsable version never passes the gate', () => {
  for (const parsed of [undefined, null, {}, { major: '0' }, { major: 0, minor: Number.NaN }]) {
    const verdict = decideMajor({ parsed, approvedMajor: 0 })
    assert.equal(verdict.allowed, false, `parsed=${JSON.stringify(parsed)}`)
  }
})

test('an invalid approvedMajor falls back to the initial baseline instead of bypassing the gate', () => {
  for (const approvedMajor of [undefined, null, -1, 1.5, '1', Number.NaN, Number.POSITIVE_INFINITY]) {
    const verdict = decideMajor({ parsed: version(1, 0, 0), approvedMajor })
    assert.equal(verdict.allowed, false, `approvedMajor=${String(approvedMajor)}`)
    assert.equal(verdict.approvedMajor, INITIAL_APPROVED_MAJOR)
  }
  assert.equal(decideMajor({ parsed: version(0, 34, 0), approvedMajor: '1' }).allowed, true)
})

test('a prerelease of the approved major is still the same major', () => {
  const parsed = { raw: '1.0.0-rc.1', major: 1, minor: 0, patch: 0, prerelease: 'rc.1' }
  assert.equal(decideMajor({ parsed, approvedMajor: 1 }).allowed, true)
})
