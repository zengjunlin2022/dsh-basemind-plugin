/**
 * The upstream BaseMind release this repository's tests and documentation were
 * last verified against.
 *
 * This is provenance, not a runtime rule: v0.2.3 accepts any locally installed
 * BaseMind and only gates a new SemVer major (lib/binary/gate.js). Nothing in the
 * plugin reads this module to decide what to run, download, install or enable.
 * Tests, fixtures, CI pins and the README's "verified against" line read from here
 * so they cannot drift from each other.
 *
 * @module dsh-basemind-plugin/lib/upstream
 */

/** The release used for reproducible tests and documentation. */
export const UPSTREAM = Object.freeze({
  version: '0.34.0',
  tag: 'v0.34.0',
  commit: '8e7b149',
  repository: 'Goldziher/basemind',
})
