import fs from 'node:fs'

// Check the tarball npm would publish: the runtime files must be present and
// tests, docs and dependency trees must stay out of the package.
const packPath = process.argv[2] ?? 'pack.json'
const [packed] = JSON.parse(fs.readFileSync(packPath, 'utf8'))
const files = packed.files.map((file) => file.path)
const have = new Set(files)

const required = [
  'package.json',
  'index.js',
  'cordis.patch.yml',
  'icon.svg',
  'README.md',
  'README.zh.md',
  'LICENSE',
  'locale/en.json',
  'locale/zh.json',
  'lib/config.js',
  'lib/config-migration.js',
  'lib/workspace-pool.js',
  'lib/upstream.js',
  'lib/binary/discovery.js',
  'lib/binary/gate.js',
  'lib/binary/probe.js',
  'lib/skills/provider.js',
  // The optional Dashboard: its Host route family and its browser half. The
  // browser half is what the dsh.client declaration in package.json names, so a
  // tarball without it would install a plugin whose Dashboard never appears.
  'lib/dashboard/client.js',
  'lib/dashboard/contracts.js',
  'lib/dashboard/history.js',
  'lib/dashboard/routes.js',
  'lib/dashboard/run.js',
  'lib/dashboard/service.js',
  'lib/dashboard/workspaces.js',
  // Exactly one DSH-specific skill. It is documentation, not vendored upstream
  // content, so it is the only file the package may carry under skills/.
  'skills/basemind/SKILL.md',
]

const missing = required.filter((name) => !have.has(name))
const forbidden = files.filter(
  (name) =>
    name.startsWith('test/') ||
    name.startsWith('docs/') ||
    name.startsWith('scripts/') ||
    name.startsWith('fixtures/') ||
    name.startsWith('.github/') ||
    name === 'pack.json' ||
    name.includes('node_modules/') ||
    /\.(exe|zip|tar\.gz)$/i.test(name),
)

// A BaseMind binary or a retired managed-install module must never ride along,
// whatever its extension or location.
for (const name of files) {
  if (/(^|\/)basemind(\.exe)?$/i.test(name)) forbidden.push(name)
  if (/^lib\/binary\/(archive|checksums|download|manager|platform)\.js$/.test(name)) forbidden.push(name)
}

// The single skill directory may contain only its SKILL.md.
const ALLOWED_SKILL_FILE = /^skills\/basemind\/SKILL\.md$/
for (const name of files) {
  if (name.startsWith('skills/') && !ALLOWED_SKILL_FILE.test(name)) forbidden.push(name)
}

if (missing.length > 0 || forbidden.length > 0) {
  console.error(JSON.stringify({ missing, forbidden }, null, 2))
  process.exit(1)
}

console.log(`pack contents ok: ${files.length} files`)
