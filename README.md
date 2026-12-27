# dsh-basemind-plugin

Workspace-aware [BaseMind](https://github.com/Goldziher/basemind) integration for
[DeepSeek Harness](https://deepseek-harness.github.io/deepseek-harness/): every
session gets BaseMind's code-intelligence tools for the repository it is working in,
with no MCP row to configure.

Since **v0.2.3** the plugin is an integration bridge only. It does **not** install,
download, update or version-manage BaseMind; you install BaseMind yourself and the
plugin finds it.

## What it does

- Starts one BaseMind MCP relay (`basemind serve`) per workspace root and shares it
  between the sessions working there.
- Registers every tool the running BaseMind advertises as `mcp__<server>__<tool>`.
  Nothing is hard-coded: a new BaseMind release that adds or renames tools needs no
  plugin release.
- Adds BaseMind's own MCP instructions to the prompt, one short harness-oriented
  bootstrap note, and one `basemind` skill that describes how to use code
  intelligence well rather than repeating upstream documentation.
- Exposes a read-only CLI adapter for the analyses that have no MCP tool.
- Optionally serves an in-GUI Dashboard with Overview, Scan, Diagnostics and
  Statistics.

It is a DSH **Host-only Cordis bundle**. It is not a standalone MCP server, not a
profile, and it has no separate client UI of its own.

## Requirements

| Component | Requirement |
| --- | --- |
| Node.js | `^24.22.3 \|\| >=26.13.1` (Volta pins `24.22.3`) |
| DeepSeek Harness | `>=0.4.0-alpha.1 <0.5.0-0` (`engines.dsh`; DSH 0.4 line only — stay on plugin `0.2.4` for 0.3.x) |
| BaseMind | **Installed separately.** Any release is accepted; a new SemVer **major** needs one human confirmation. The repository's tests are verified against **0.34.0** (`lib/upstream.js`, provenance only). |

Install BaseMind from its official instructions: <https://basemind.ai/start/introduction/>

## Install

```bash
# CLI-managed profile
dsh plugin --profile <profile> add dsh-basemind-plugin

# or add the bundle name to the profile's cordis.patch.yml
```

Restart DSH after installing or upgrading the plugin. There is no hot reload for Host
code.

## Where the executable comes from

One executable is chosen per Host and shared by the MCP relay, the CLI tool, the
Dashboard and `/basemind-status`. The order is fixed:

1. an explicitly configured `command`
2. `BASEMIND_BIN`
3. `basemind` on `PATH`

An explicit value is authoritative. If it cannot be resolved or does not answer
`--version` with a parseable version, the selection fails with a diagnostic instead
of silently falling back to a different executable. Note that writing `command`
at all counts as explicit — including the literal default `basemind`; leave
`command` unset if you want `BASEMIND_BIN` to win. `BASEMIND_BIN` is read from the
process environment only; putting it in the row's `config.env` sets the relay's
child environment, not the discovery input. No network request is made at any point.

The retired managed cache (`$DSH_HOME/cache/dsh-basemind-plugin/managed-binaries/`)
is **never** traversed, used or deleted. A `command` or `BASEMIND_BIN` that points
into it — directly or through a symlinked `DSH_HOME` — is refused with a migration
hint.

A stable result (success, missing/unparsable/unexecutable file, retired cache,
unapproved major) is cached for the process. A transient failure — a `--version`
timeout, an aborted probe, a momentary spawn error, an unresolvable command — is
retried by the next attempt and by `/basemind-status`, so installing or fixing
BaseMind does not require a restart. Replacing an executable that was **already
selected** does require restarting DSH, because a live relay is using it.

`command` accepts a native executable or a `.cmd`/`.bat` launcher. A launcher whose
path or arguments contain whitespace or cmd metacharacters is rejected with an
actionable error, because cmd.exe cannot receive an escaped payload.

## SemVer major gate

The approved major is persisted in the row config and starts at `0`, so any `0.x`
release — including a new minor — needs no confirmation. A **different** major is
refused before any relay, CLI call or Dashboard scan runs. Nothing on the DSH side is
affected; sessions keep working without BaseMind.

To approve a new major after a human review, edit the `dsh-basemind` row:

```yaml
- id: dsh-basemind
  config:
    approvedMajor: 1
```

Then restart DSH. The plugin never approves a major on its own, and an unreadable
value falls back to `0` rather than widening access.

## Configuration

| Field | Default | Meaning |
| --- | --- | --- |
| `serverName` | `basemind` | Tool prefix: `mcp__<serverName>__<tool>`. |
| `command` | `basemind` | Explicit executable (highest priority). |
| `args` | `["serve"]` | Relay arguments. A user `--root` is stripped; the plugin owns the root. |
| `env` | `{}` | Extra environment for the relay. |
| `approvedMajor` | `0` | The only SemVer major allowed to run. |
| `toolCallTimeoutMs` | `120000` | Per MCP tool call. |
| `startupTimeoutMs` | `60000` | MCP handshake budget. |
| `coldStartTimeoutMs` | `15000` | How long the first turn waits for the relay. `0` disables the wait. |
| `maxClients` | `32` | Maximum concurrent relays. |
| `discoveryRoot` | `agent` | `agent`, `agent-first` or `default`. |
| `skills` | `true` | Register the `basemind` skill. |
| `bootstrap` | `true` | Register the bootstrap prompt note. |
| `cliTool` | `true` | Register the read-only CLI tool. |
| `dashboard` | `true` | Register the optional Dashboard routes. |
| `dashboardHistory` | `true` | Persist the last 10 scans under the plugin's own cache. |
| `logStderr` | `true` | Include a relay stderr tail in the log on failure. |
| `failOnStartupError` | `false` | Make `apply` reject when no binary is available. |

## Tools

The tool list comes from the running server, so it matches the installed BaseMind.
Under 0.34.0 the verb tools are `code_grep`, `code_outline`, `code_read`,
`code_refs`, `code_search`, `code_symbols`, `docs_search`, `find_files`,
`git_blame`, `git_diff`, `git_log`, `index_rescan`, `index_status`, `memory_save`
and `memory_search`; a comms build adds `agent_inbox`, `agent_post` and
`agent_threads`. Older releases expose the mode-based tools instead. Where the
server sends one, the result envelope carries `structuredContent`; the text block
may be TOON or line-oriented and is never parsed.

`isConcurrencySafe()` is `false` for every tool: the set includes writes and shell
access.

## Agent guidance

Three surfaces, each with one job:

- **MCP instructions** — BaseMind's own, forwarded verbatim (bounded to 32 KiB).
- **Bootstrap section** — a short, stable note about retrieval order, evidence
  checks, workspace routing and the native fallback. No tool names, parameters or
  version-specific text, so it cannot drift from the server.
- **`basemind` skill** — one DSH-specific skill at rank 1000, which means any skill
  you define with the same name wins. The plugin ships no copy of BaseMind's own
  documentation.

When BaseMind cannot answer an ordinary file task, the guidance says to fall back to
DSH's own read/grep/glob and shell tools. Edits always use DSH's native file tools:
BaseMind is read-only.

## CLI tool

`mcp__basemind__cli` runs the same selected binary with an argv array, never through
a shell. Only read-only verbs are admitted (`code explain/impact/deadcode/cycles`,
`migration check`, `overview`, `git hotspots`, `doctor`, `status`, `upgrade --plan`,
`manual`, `code search`, `code refs`, `cache stats`, `admin telemetrytokens`, …). The
allowlist, timeout, cancellation, output caps and spill handling are unchanged from
v0.2.2.

## Dashboard

When a Web server is composed, the plugin registers four Host-only routes:

- **Overview** — `basemind status --json`, the active scan and the last Dashboard scan.
- **Scan** — an explicitly confirmed scan with a scope, a queue, mutual exclusion and
  cancellation.
- **Diagnostics** — `basemind doctor --json` plus `status --json`, the selected
  binary (path, source, version, approved major) and the relay count.
- **Statistics** — `basemind cache stats --json` and telemetry.

Unknown data is shown as unavailable, never as `0`. A missing field or a failing
command degrades one card, not the page. Registration is passive: with the Dashboard
closed nothing polls and nothing runs.

## `/basemind-status`

A human command that consumes no model tokens. It reports the selected executable,
its source and version, the approved major, the MCP/CLI/Dashboard state and the
actions that would fix an unusable state.

## 0.2.5 (stable)

`0.2.5` is the stable release for the **DSH 0.4 line**: `engines.dsh` is
`>=0.4.0-alpha.1 <0.5.0-0`, `engines.node` is `^24.22.3 || >=26.13.1`, and it is
published under the npm `latest` dist-tag and as a stable GitHub Release. **DSH 0.3.x
users stay on `0.2.4`; DSH 0.2.x users stay on `0.2.3`** — this version does not
install or load on those older runtimes.

- Workspace directories come from
  `workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId)`
  instead of the removed `workspace.path`.
- The runtime code is unchanged from `0.2.5-alpha.1`; this release only drops the
  prerelease suffix. The test environment was upgraded to official DSH `0.4.0-rc.1`
  and the complete repository and Windows x64 real-Desktop checks were rerun.
- Verified combination (Windows x64 real Desktop): DSH `0.4.0-rc.1`
  (`dsh-v0.4.0-rc.1`, commit `a27af8b2726eccfcbdbffc1c79b5100248bb81bc`), BaseMind
  `0.34.0`, Node `24.22.3`. macOS, Linux and Windows ARM64 were **not** verified on
  real hardware; CI covers unit tests and packing on Windows x64 and Ubuntu x64,
  which is not a real Desktop run.

See [`CHANGELOG.md`](./CHANGELOG.md) and the
[`docs/2026-12-27-dsh-v0.4.0-rc.1-compat-report.md`](./docs/2026-12-27-dsh-v0.4.0-rc.1-compat-report.md)
for the rc.1 compatibility matrix, complete verification and release record.

## 0.2.4 (stable)

`0.2.4` is the stable release for the **DSH 0.3.0 line only**: `engines.dsh` is
`>=0.3.0-rc.1 <0.4.0-0` and `engines.node` is `^24.22.3 || >=26.13.1`. It is published
under the `latest` dist-tag. **If you are still on a DSH 0.2.x runtime, stay on
`0.2.3`** — this version will not install or load there.

Verified combination: DSH `0.3.0-rc.1`, BaseMind `0.34.0`, Node `24.22.3`, on Windows
real-machine. macOS and Linux are **not** verified on hardware; CI covers unit tests
and packing only. See [`CHANGELOG.md`](./CHANGELOG.md) and the seam-by-seam
compatibility report in
[`docs/2026-12-14-dsh-v0.3.0-rc.1-compat-report.md`](./docs/2026-12-14-dsh-v0.3.0-rc.1-compat-report.md).

## Upgrading from 0.2.2

- The plugin no longer downloads BaseMind. If you relied on the managed copy, install
  BaseMind yourself and point `command` or `BASEMIND_BIN` at it.
- The retired fields `binaryDownload`, `binaryPolicy`, `binaryFallback`,
  `autoProvision` and `npxSpec` are removed from the row config on first start through
  DSH's official configuration editor (atomic, comment-preserving, rolled back on
  failure). The migration only touches those five keys. If the editor is unavailable
  or the row is not addressable, the file is left untouched and `/basemind-status`
  says so.
- The ten vendored BaseMind skills are replaced by one DSH-specific skill.
- `lib/binary/{archive,checksums,download,manager,platform}.js` and the
  `Managed binary` workflow are gone. The old cache directory is left in place; delete
  it yourself if you want the disk space.

## Security

- The relay runs through `ctx.subprocess.resolveExecutable()`/`spawn()`, never through
  `node:child_process` and never through a shell.
- The child environment is scrubbed: `DSH_*` and secrets never reach BaseMind. Your
  `BASEMIND_*` values (for example `BASEMIND_DATA_HOME`) do pass through.
- The plugin writes only its own cache: the bounded scan history under
  `$DSH_HOME/cache/dsh-basemind-plugin/` (`dashboardHistory: false` disables it).
- It never deletes your BaseMind index, memory, documents, scan history or the old
  managed cache.
- Dashboard routes stay loopback/same-origin only, with a fixed command and argv, a
  registry-resolved workspace id and a validated repo-relative scan scope.
- Unload terminates the relays the plugin owns. It never stops a shared BaseMind
  daemon.

## Verification

```bash
npm run check        # syntax + bundle manifest
npm run check:pack   # tarball contents
npm test             # unit tests; real-BaseMind suites skip without a binary
npm run verify       # all three
```

The external-binary suites run against a real BaseMind installed outside the plugin:

```bash
BASEMIND_BIN=/path/to/basemind BASEMIND_REQUIRE_INTEGRATION=1 \
  node --test test/integration.test.mjs test/integration-legacy.test.mjs
```

`BASEMIND_REQUIRE_INTEGRATION=1` turns a skip into a failure, so a release gate cannot
pass on a skip. CI covers Windows x64 and Ubuntu x64 on Node 24.22.3.

On a working tree that contains the ignored `DSH_TEST` checkout, scope Node's test
discovery to the plugin tests (`npm run verify -- "test/*.test.mjs"`), otherwise
`node --test` also walks the built tests inside `DSH_TEST`.

## License

MIT.
