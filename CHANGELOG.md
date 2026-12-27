# Changelog

All notable changes to `dsh-basemind-plugin` are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.5] - 2026-12-27

**Stable release for DSH `>=0.4.0-alpha.1 <0.5.0-0` (the DSH 0.4 line).** Users on
DSH 0.3.x stay on `0.2.4`; users on DSH 0.2.x stay on `0.2.3`. Published to npm under
the `latest` dist-tag and as a stable GitHub Release.

### Changed

- `version` is now `0.2.5`; the prerelease suffix from `0.2.5-alpha.1` is removed.
  `engines.dsh` remains `>=0.4.0-alpha.1 <0.5.0-0` (already accepts `0.4.0-rc.1`), and
  `engines.node` remains `^24.22.3 || >=26.13.1`. There are no runtime code changes
  relative to `0.2.5-alpha.1`; the workspace-environment migration and all public
  behavior are unchanged.

### Compatibility

- The repository-local `DSH_TEST` was upgraded from `dsh-v0.4.0-alpha.1` to
  `dsh-v0.4.0-rc.1` (commit `a27af8b2726eccfcbdbffc1c79b5100248bb81bc`) and rebuilt.
  Source/guide comparison found no product incompatibility: the services this plugin
  uses remain compatible, and the removed or changed Agent, PTC, workspace-stop and
  type-only surfaces are not used by this plugin.
- The only tracked runtime-manifest change is the version string; README, CHANGELOG,
  AGENTS, runbook and the rc.1 compatibility report were updated for the stable release.

### Verification

- `npm run verify -- "test/*.test.mjs"` on the final `0.2.5` tree with
  `BASEMIND_REQUIRE_INTEGRATION=1`, `BASEMIND_DASHBOARD_INTEGRATION=1`,
  `BASEMIND_BIN` pointing at the installed BaseMind 0.34.0, and the isolated
  `BASEMIND_DASHBOARD_DATA_HOME`: exit 0 — `syntax ok: 25 files`,
  `bundle manifest ok`, `pack contents ok: 35 files`, **391 tests / 391 pass / 0 fail
  / 0 skip** (~32.9 s), including real BaseMind integration, legacy integration and
  Dashboard integration.
- `DSH_TEST/scripts/verify-test.ps1` on DSH `0.4.0-rc.1`: **31 passed, 0 failed**;
  the official Plugin Manager RPC reports bundle `0.2.5` enabled with
  `include:dsh-basemind` active.
- Windows x64 real Desktop (DSH `0.4.0-rc.1` + plugin `0.2.5` + BaseMind `0.34.0`):
  a real model turn called `mcp__basemind__index_status` successfully
  (`isError:false`, `vue3-demo`, 3 files / 74 blobs); both BaseMind prompt sections
  matched byte-for-byte once each in order; `/basemind-status` reported plugin `0.2.5`
  with 19 MCP tools, CLI, Dashboard and skills registered; Dashboard diagnostics
  reported plugin `0.2.5`, BaseMind `0.34.0`, doctor all ok; Overview, Scan,
  Diagnostics and Statistics tabs all rendered real data; live disable removed the
  plugin row, made Dashboard return 404 and cleaned up the test daemon, and live
  re-enable restored active state and Dashboard access.
- The broader rc.1 compatibility pass also exercised `code_outline` after live
  re-enable, MCP resources (`basemind://status`), the `basemind` skill, multi-workspace
  routing and a completed Dashboard full scan. Evidence is kept under ignored
  `DSH_TEST/evidence/2026-12-27-v0.4.0-rc.1/` and
  `DSH_TEST/evidence/2026-12-27-v0.2.5-release/`.
- **Not verified on real hardware:** macOS, Linux, Windows ARM64; BaseMind versions
  other than 0.34.0; non-Standard presets. CI covers Windows x64 and Ubuntu x64 unit
  tests and packing, not Desktop runtime.

### Release

- Stable npm release `dsh-basemind-plugin@0.2.5` on `latest` and GitHub Release
  `v0.2.5` (tarball plus `SHA256SUMS.txt`), produced by `.github/workflows/release.yml`.
  The prior `0.2.5-alpha.1` GitHub-only prerelease and the npm `next` dist-tag are not
  moved by this release. Full hashes and run links are recorded in the compatibility
  report.

## [0.2.5-alpha.1] - 2026-12-24

**Pre-release for DSH `>=0.4.0-alpha.1 <0.5.0-0` only.** Users still on a DSH `0.3.x`
runtime stay on `0.2.4`; this version does not install or load there. It is published
as a **GitHub pre-release only** (tarball plus `SHA256SUMS.txt`), **not to npm**; npm
`latest` stays `0.2.4` and `next` stays `0.2.4-alpha.2`. This is not the `0.2.5` stable
release; that waits until official DSH reaches the `0.4.0` rc line.

### Changed

- `version` is now `0.2.5-alpha.1`; `engines.dsh` is now
  `>=0.4.0-alpha.1 <0.5.0-0` (previously `>=0.3.0-rc.1 <0.4.0-0`). `engines.node`
  (`^24.22.3 || >=26.13.1`), `volta`, `files` and the bundle manifest are unchanged.
  The SemVer gate was checked with DSH's semver 7.8.5 and
  `{ includePrerelease: true }`: `0.4.0-alpha.1`, `0.4.0-alpha.2`, `0.4.0-rc.1`,
  `0.4.0` and `0.4.1` are accepted; `0.3.0-rc.5`, `0.3.0`, `0.4.0-alpha.0`,
  `0.5.0-alpha.1` and `0.5.0` are rejected (10/10 expected).

### Compatibility

- **Workspace API migration (DSH 0.4):** the Dashboard workspace provider no longer
  reads the removed `workspace.path`; each directory comes from
  `workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId)`.
  There is no 0.3 fallback and no version-string branch. Missing registry,
  missing/throwing `environments.mainDirectory`, unknown environment ids and old
  `path`-only records degrade to `{ source: 'error', items: [] }` without inventing
  items; the existing `{ source: 'unavailable', items: [] }` case is preserved.
  `test/dashboard-workspaces.test.mjs` was rewritten for the 0.4 doubles and grew to
  10 passing cases.
- Checked the DSH `0.4.0-alpha.1` upgrade guide (tag `dsh-v0.4.0-alpha.1`, commit
  `e018ed8b99eca2bef24dcd5299146e4e9ab002c4`); per-item verdicts and `path:line`
  evidence are in the compatibility report. No third product incompatibility was
  found: the remaining guide items are compatible or not applicable to this plugin.
- The only product code changes are `lib/dashboard/workspaces.js`,
  `test/dashboard-workspaces.test.mjs` and the two manifest fields above. No change
  to `index.js`, `cordis.patch.yml`, dependencies, workflows or the Client bundle.

### Verification

- `node --test test/dashboard-workspaces.test.mjs` — 10 pass, 0 fail (TDD red run
  recorded first with 8 failing cases).
- `npm run check` — exit 0: `syntax ok: 25 files`, `bundle manifest ok`.
- `npm run check:pack` — exit 0: `pack contents ok: 35 files`; no `docs/`, `test/`,
  `scripts/` or `DSH_TEST` in the tarball listing.
- `npm run verify` (bare) is not usable in this local working tree because the ignored
  `DSH_TEST` checkout contains built `.js` tests and `scripts/*-test.mjs` that Node's
  default test discovery picks up; the failed bare run is kept as evidence and no
  product script was changed to hide it. The scoped equivalent
  `npm run verify -- "test/*.test.mjs"` (same `check`, `check:pack`, test stages) with
  `BASEMIND_REQUIRE_INTEGRATION=1`, `BASEMIND_DASHBOARD_INTEGRATION=1`,
  `BASEMIND_BIN` set to the local `basemind.exe`, and an isolated preloaded
  `BASEMIND_DASHBOARD_DATA_HOME` exited 0: **391 pass, 0 fail, 0 skip** (37.7 s),
  including real BaseMind 0.34.0 integration, legacy integration and Dashboard
  integration.
- `DSH_TEST/scripts/verify-test.ps1` — 31 PASS, 0 FAIL on Windows x64 with the 0.4.0
  checkout; probe reports `include:dsh-basemind` enabled+active and bundle
  `0.2.5-alpha.1`.
- Real Windows x64 Desktop (DSH `0.4.0-alpha.1`, plugin `0.2.5-alpha.1`, BaseMind
  `0.34.0`): new Plugin Manager UI loads and runs the plugin with no compatibility
  warnings; real model turns called `index_status`, `code_outline`, `code_grep` and
  `cli` successfully (`isError:false`); the two prompt sections are present exactly
  once with the expected sizes/order; the `basemind://status` resource, `basemind`
  skill and `/basemind-status` command work. Dashboard Overview, Diagnostics,
  Statistics and Scan load real data; a full scan of the small `vue3-demo` fixture
  completed (15.7 s, scanned 6) and wrote history. The plugin can be disabled/re-enabled
  live (relays drop to 0; existing sessions immediately regain tools) and survives a
  restart. A temporary nonexistent `command` produced the documented unavailable
  diagnostic, 0 relays and no Host crash; restoring the patch restored tool calls.
- Test-environment-only deviation (ignored, not part of the npm package): the Windows
  workspace/`DSH_TEST` tree inherits a Low mandatory integrity label, so Electron
  processes launched from it cannot create DSH's `%TEMP%\dsh-subprocess-*` spill
  directory. `DSH_TEST/scripts/_test-env.ps1` now points the test process tree's
  `TEMP`/`TMP` at `DSH_TEST/temp`; no ACL, official source or formal profile was
  changed.
- **Not verified:** macOS, Linux and Windows ARM64 real Desktop; BaseMind versions
  other than 0.34.0; npm publish (intentionally not performed).

### Release

- GitHub pre-release `v0.2.5-alpha.1` only, with tarball and `SHA256SUMS.txt`; npm
  untouched. After official DSH enters `0.4.0` rc, `0.2.5` stable may be released by
  removing the prerelease suffix per the repository version cadence rule.

## [0.2.4] - 2026-12-14

**Stable release, DSH `>=0.3.0-rc.1 <0.4.0-0` only.** Users still on a DSH `0.2.x`
runtime must stay on `0.2.3`; this version will not install or load there.

### Changed

- **`engines.dsh` is now `>=0.3.0-rc.1 <0.4.0-0`.** The previous range
  `>=0.2.3-alpha.4 <0.3.0-0` does not contain `0.3.0-rc.1` under SemVer: `0.3.0-0`
  sorts *below* `0.3.0-rc.1`, because a numeric prerelease identifier has lower
  precedence than an alphanumeric one. DSH's engine gate therefore refused to load
  the plugin on a `0.3.0-rc.1` runtime. `engines.node` (`^24.22.3 || >=26.13.1`) and
  `volta.node` (`24.22.3`) are unchanged.

### Compatibility

- Checked every DSH seam this plugin touches against the `dsh-v0.3.0-rc.1` source
  (`bb6cdc3826`) rather than against release notes: 22 items (C1–C22), of which
  **15 compatible, 6 not applicable, 1 needed a change** (C1 — this `engines.dsh`
  declaration).
- **No other code change was required**, and none was made. The `environment → host`
  rename family (tools, working directory, sandbox, workspace-changes) is not used by
  this plugin; `systemPrompt`'s `personaPrefix`/`personaSuffix` is not set; the
  vendored Cordis is actually **`4.2.0`** — `4.0.0-rc.12` was an earlier upgrade, not
  part of this delta — and only version strings changed in that range; the Client
  loading contract (`__ModuleLoader__`, `dsh.client`, `slots`, `locale`) is unchanged.
- Per-item verdicts with `path:line` evidence:
  [`docs/2026-12-14-dsh-v0.3.0-rc.1-compat-report.md`](./docs/2026-12-14-dsh-v0.3.0-rc.1-compat-report.md).

### Verification

- `npm run verify` — exit 0: `syntax ok: 25 files`, `bundle manifest ok`, `pack
  contents ok: 35 files`; tests 385 total, 384 pass, 0 fail, **1 skip**
  (`integration-dashboard.test.mjs`, needs `BASEMIND_DASHBOARD_INTEGRATION=1`), 34.6 s.
- Real BaseMind **0.34.0** integration (`BASEMIND_REQUIRE_INTEGRATION=1`) — exit 0,
  **8/8 pass**, 27.9 s; the first cold-start index took about 14 s and did not hit a
  timeout.
- Legacy integration against the same 0.34.0 binary — **1/1 pass**.
- Real Desktop, DSH `0.3.0-rc.1` + plugin `0.2.4` on Windows — **all 9 runtime checks
  passed**: load and version reporting, real tool calls, exactly one plugin prompt
  section, resources, workspace switching, disable → re-enable without restarting the
  app, Dashboard with live data, the missing-executable error path, and clean
  relay/daemon shutdown.
- **Not verified**: BaseMind **0.29.3–0.32** — no such binary was available on this
  machine, so the legacy suite only ran against 0.34.0 — and **macOS/Linux**
  real-machine behaviour; CI covers unit tests and packing only.
- Evidence: `D:\02_zengjunlin\DSH_TEST\evidence\2026-12-14-v0.3.0-rc.1\`
  (`task5-verify-integration.md`, `task6-real-machine.md`, `t6-*` screenshots).

### Client

- **The Dashboard is unchanged.** Only its contract was re-checked against
  `0.3.0-rc.1`: `webServer.register`/`WebRoute`, the `plugins.row.config` slot and the
  client module loader all keep the same shape, so no Client code was touched.

## [0.2.4-alpha.2] - 2026-12-07

**Pre-release for DSH `0.2.3-alpha.4` only** (same `engines.dsh` range as `0.2.4-alpha.1`).

### Fixed

- **The instructions section no longer competes with a user's own MCP row.** DSH
  `0.2.3-alpha.4` no longer rejects a duplicate prompt-section name: registration
  appends, and assembly keeps the *latest* definition
  (`system-prompt/src/index.ts:547-566`, `:704-714`). This plugin used to prefer
  `mcp:<server>` and fall back to `mcp:<server>:plugin` only when the first name
  threw — under alpha.4 that `try` never fails, so a user who still had an MCP row
  named `basemind` silently lost one of the two instruction sections. The plugin now
  always registers `mcp:<server>:plugin`, so both sections survive side by side.

- **Enabling the plugin again no longer leaves it dormant.** DSH applies a Plugin
  Manager enable/disable live by recomposing the row through HMR, while sessions
  stay open. Those Agents were created earlier, so `agent/created` never fires
  again, and `discoveryRoot: 'agent'` had nothing to start from: the reactivated
  instance idled with no relay and no tools until the app was restarted. Activation
  now adopts an Agent that already exists (`currentInitiator()`, else the last entry
  of `agents.list()`).

### Changed

- `engines.node` now mirrors DSH exactly: `^24.22.3 || >=26.13.1`. The previous
  `>=24.22.3` also admitted Node 25.x, which DSH itself refuses. Volta still pins
  `24.22.3`.

### Tests

- The suite's `systemPrompt` double now models alpha.4 (append, latest wins) instead
  of the old "reject duplicates" behaviour, so a regression in this area surfaces.
  Added a case that pre-registers `mcp:basemind` — as DSH's MCP client does — and
  asserts both it and the plugin's section stay registered.

## [0.2.4-alpha.1] - 2026-12-07

**Pre-release for DSH `0.2.3-alpha.4` only.** This version raises `engines.dsh` to
`>=0.2.3-alpha.4 <0.3.0-0`, so it will **not** install on the current stable
Desktop (`0.2.2-rc.5`); users still on a 0.2.2 build must stay on `0.2.3.x`.
It is published under the `next` dist-tag, and `latest` stays on `0.2.3`.

### Changed

- **`engines.node` is now `>=24.22.3`** (Volta pins `24.22.3`). DSH `0.2.3-alpha.4`
  declares `^24.22.3 || >=26.13.1`, so the previous `24.20.0` floor can no longer
  build or run the target runtime. CI, the compatibility workflow and the release
  workflow now all pin `24.22.3`.
- **`engines.dsh` is now `>=0.2.3-alpha.4 <0.3.0-0`.**

### Compatibility

Checked every DSH seam this plugin touches against the `dsh-v0.2.3-alpha.4` source
(`da0d984253`) rather than against release notes. The verdict for each item, with
file/line evidence, is in
[`docs/2026-12-07-dsh-v0.2.3-alpha.4-compat-report.md`](./docs/2026-12-07-dsh-v0.2.3-alpha.4-compat-report.md).

- Unchanged and still correct: `ctx.tools.register/get`, `ToolDefinition`,
  `systemPrompt.section`/`getSectionOrder`, `ctx.get` returning `undefined` for an
  absent optional service, `mcpResources`, `configEditor`, `workspaceRegistry`,
  `skills`, `commands`, `locale`, the client module loader, `plugins.row.config`,
  and the `[error=<code>]` / `[jsonrpc=<code>]` result projection.
- No code change was needed for `ToolDefinition.environment`: a stdio-bridged MCP
  tool runs in the Host process and is bound to this machine, which is exactly what
  omitting the field means. Declaring `bound` or `independent` would misreport it.
- No per-step conditional tool enablement was adopted: DSH's equivalent
  (`restrict` / `AgentToolRegistry`) is per-Agent visibility, while this plugin's
  tool set is authoritative from MCP `tools/list` discovery.
- `ctx.emit`, `Session`, the removed `working_directory` tool, and subpath imports
  are not used by this plugin, so those changes cannot affect it.

### Known limitations

- Real-machine verification for this release is **Windows only**; macOS and Linux
  are covered by CI alone.
- The release workflow publishes pre-release tags to the `next` dist-tag and marks
  the GitHub Release as a pre-release.

## [0.2.3] - 2026-11-30

**Breaking behaviour change, shipped under a patch version deliberately.** v0.2.3
stops being an installer: the plugin no longer downloads, verifies, extracts,
installs or pins BaseMind, and it no longer ships BaseMind's own documentation.
Anyone who relied on the managed copy must install BaseMind themselves and point
`command` or `BASEMIND_BIN` at it.

### Changed

- **Local discovery replaced the Binary Manager.** One executable per Host is chosen
  by a fixed order — explicit `command`, then `BASEMIND_BIN`, then `basemind` on
  `PATH` — probed once through the same argv shaper the relay uses, and shared by the
  MCP relay, the CLI tool, the Dashboard and `/basemind-status`. An explicit value
  that cannot be resolved or parsed fails instead of silently falling back, and no
  network request happens on any path.
- **A SemVer major gate replaced the version pin.** `approvedMajor` (default `0`)
  is the only major allowed to run; a `0.x` minor bump never needs confirmation, and
  a different major is refused before any relay, CLI call or Dashboard scan starts.
  The plugin never approves a major on its own.
- **One DSH-specific `basemind` skill replaced the ten vendored upstream skills.**
  It covers capability choice, evidence checking, workspace routing and the native
  fallback, and lists no fixed tool names, parameters or versions, so it cannot drift
  from the running server. Any user-defined skill with the same name still wins.
- **The bootstrap prompt note is shorter and version-free.** It no longer repeats
  BaseMind's instructions or enumerates CLI verbs; the server's instructions, tool
  descriptions and schemas are the playbook.
- **The retired row fields are migrated away once**, through DSH's official
  `configEditor` transaction (atomic, comment-preserving, rolled back on failure):
  `binaryDownload`, `binaryPolicy`, `binaryFallback`, `autoProvision`, `npxSpec`.
  Only those five keys are touched. If the editor or the row is unavailable the file
  is left untouched and the reason is reported.
- **Dashboard degradation is explicit.** Diagnostics shows the selected binary's
  path, source, version and approved major; unknown data stays unavailable rather
  than `0`, and a failing command degrades one card instead of the page.

### Removed

- `lib/binary/{manager,archive,checksums,download,platform}.js`, the
  `Managed binary` workflow, the managed-install fixtures and integration suite, and
  `scripts/sync-basemind-skills.mjs` with `skills/.dsh-adapt.json` and
  `skills/UPSTREAM.json`.
- The ten vendored skills and their license copy.
- The `sync:skills` and `check:skills` npm scripts.

### Unchanged

- Per-workspace relay sharing, MCP schema normalisation, resources,
  `structuredContent`, workspace routing, relay recovery and disposal.
- The Dashboard's four tabs, scan history, mutual exclusion, loopback/same-origin
  fence and fixed argv.
- The CLI tool's read-only allowlist, timeout, cancellation, output caps and spill.
- The old managed cache directory itself: it is never traversed, executed or deleted.

### Verification

- `npm run verify` green on Windows x64, Node 24.20.0.
- The external-binary suites pass 9/9 against a real BaseMind **0.34.0** installed
  outside the plugin (`BASEMIND_BIN`), including the MCP handshake, per-root routing,
  resources and a real tool call.
- Real Desktop/Agent acceptance for v0.2.3 is **NOT RUN**; see
  `docs/2026-11-30-basemind-decoupling-v0.2.3-report.md` for the blocker and the
  remaining risk.

## [0.2.2] - 2026-11-25

### Added

- **An optional, token-free BaseMind Dashboard on the Plugins page.** On a host that composes a Web server, the BaseMind row gains a **Configure** control that opens a full page: **Overview** (index health, file/blob counts, index size, language shares, most-imported, BaseMind's own notice), **Scan** (confirm-first full scan, incremental scan of repo-relative paths, per-project history of the last ten scans, real state and elapsed time), **Diagnostics** (plugin/binary/index/relay facts plus every `basemind doctor` check) and **Statistics** (cache components and machine-global telemetry with labelled scopes). The browser half is a hand-written DSH module-loader bundle (`lib/dashboard/client.js`), so the package stays dependency-free and build-free.
- **A narrow Host route family** `/api/dsh-basemind-dashboard/*` behind a loopback plus same-origin fence: five exact routes for six operations over registry workspace ids, no arbitrary verb, cwd, environment or path. Reads are serialised Host-wide (one BaseMind child at a time, bounded queue, identical-request coalescing) and cached for 5 seconds; scans are explicit, machine-wide serialised, and unaffected by a client disconnect.
- **`lib/dashboard/`**: `contracts.js` (JSON normalisers that keep unknown values `null`, never `0`), `run.js` (argv-only spawn through `ctx.subprocess.spawn`), `workspaces.js` (`ctx.workspaceRegistry`), `history.js` (bounded atomic JSON in the plugin cache), `service.js`, `routes.js`, `client.js`.
- **Two settings**: `dashboard` (default `true`, passive route registration only) and `dashboardHistory` (default `true`; the only Dashboard file written is its own bounded scan history under `$DSH_HOME/cache/dsh-basemind-plugin/dashboard/`). Both are declared in `cordis.patch.yml`.
- **A real-base-binary Dashboard gate**: `test/integration-dashboard.test.mjs` (opt in with `BASEMIND_DASHBOARD_INTEGRATION=1` and a warm `BASEMIND_DASHBOARD_DATA_HOME`) plus 65 unit tests over the contracts, history, service, routes, workspace provider and client bundle, and four index-level wiring tests in `test/index.test.mjs` (Web server present at apply, arriving late, absent, and the shutdown ordering). `scripts/check-pack.mjs` now requires the seven Dashboard modules in the tarball.

### Fixed

- **Two defects the first review pass missed, found by an independent review and fixed with regression tests.** GET and POST `/scan` registered two exact routes with the same path; the real Web server keys exact routes by path and threw, which left five routes registered, made POST unreachable (405) and skipped the service disposal. The family is now one method-dispatching `/scan` route plus all-or-nothing registration with rollback. Separately, the four tab views were invoked as plain functions, so opening the Scan tab added ScanView's hooks to the page's hook chain and threw React's hook-order error; every view is now a real component element. Also fixed: incremental scope entries whose normalised form starts with `-` (including `./--x`) were passed to BaseMind as flags, the webServer retry used a non-existent Cordis event, and seven smaller findings (scope cap, dispose abort merging, invalidation epoch, non-overlapping polling, null-safe labels, diagnostics health fallback, config tests). Evidence: `docs/2026-11-25-basemind-dashboard-review-fix-report.md`.

- **The Statistics scope note leaked two English sentences into a Chinese page.** The Host payload declares its scopes as fixed English strings (`lib/dashboard/service.js:396-397`) and the browser half rendered them verbatim, so a zh-CN UI showed `machine-global cache directory …` and `machine-global BaseMind tool telemetry …` under 統計範圍. Those two lines now come from the client dictionary (`statistics.scope.cache` / `statistics.scope.telemetry`), so both languages render their own copy; the payload keeps the scope declaration as API data and is no longer displayed. Regression test: `test/dashboard-client.test.mjs` — "StatisticsView renders the scope copy in the UI language, not the payload text".

### Notes

- BaseMind 0.34.0 exposes no scan progress, percentage or cancel API, and no BaseMind-reported last-scan timestamp. The page says so and shows only real state, elapsed time and the last Dashboard-submitted scan; it never simulates progress or fills unknown values with 0.
- Disk usage, telemetry and process RSS are machine-global (RSS is the query process's own peak), and they are labelled that way. `Estimated Tokens Saved` stays BaseMind's heuristic against a grep+read baseline.
- The Dashboard's real Web UI acceptance ran on 2026-11-25 against an isolated `DSH_HOME`, a real `dsh web` instance and a real BaseMind 0.34.0: the Configure control, the four tabs on live data (2,061 files), a completed incremental scan with its history row, English and Chinese copy, dark theme, disable/re-enable of the route family, and 22 open/close cycles with no DOM or child-process growth. Evidence: `docs/2026-11-25-basemind-dashboard-desktop-acceptance-report.md`. It was re-verified on 2026-11-26 in the official DSH_TEST Desktop (same 0.2.2-rc.5 checkout), where the Dashboard also renders on the Desktop's own web server and an incremental scan completed in 214 ms.
- P5 latency is now measured rather than argued: 60 interleaved samples on that Desktop Host (20/20 realistic Dashboard load, 10/10 saturated) show no repeatable Agent slowdown — turn median 2160 → 2107 ms and 2191 → 2152 ms, tool round trip 21 → 21 ms, all samples answering identically. A full headless **model** turn is still **NOT RUN**: the headless composition loads the plugin and registers 19 `mcp__basemind__*` tools, but the test credential is only usable from the Desktop process. Evidence: `docs/2026-11-26-basemind-dashboard-testenv-acceptance-report.md`.
- The Configure control lives on the **package detail** page's component row (**Plugins → 查看 BaseMind → 包含的組件 → 配置**), not on the installed-plugin list row; the plugin manager only renders it from `PackageDetail`. Both READMEs now name that path.
- No Agent tool, skill, prompt section, MCP tool, timer, relay or daemon was added. Nothing runs while the page is closed, and a passive view never builds an index or downloads a binary.
## [0.2.1] - 2026-11-25

### Fixed

- **The release gate's own environment broke six unit tests.** The release and compatibility workflows export `BASEMIND_BIN` so the real integration suites find a binary, and `resolveLaunch` gives that override precedence over the default command. `test/executable.test.mjs` never isolated the variable, so the six `.cmd`/`comspec` cases failed only in that environment — after the managed gate had already passed, which is how the first `v0.2.0` release run died at `npm test`. The file now clears `BASEMIND_BIN` before every test and restores the inherited value afterwards; the two tests that exercise the override still set it themselves.

## [0.2.0] - 2026-11-25

### Added

- **A real managed-binary integration suite with its own gate.** `test/integration-managed.test.mjs` lets the plugin's own Binary Manager download the pinned release over the real network, verify the published SHA256, extract the complete tree, install it into a throwaway `DSH_HOME`, and then drive the real MCP relay (initialize, tools, resources, index_status, code_outline/code_symbols/code_read/code_refs/code_grep, git_log, structuredContent) and the real CLI adapter (status, doctor, overview, `code explain`) from that same binary. `BASEMIND_REQUIRE_MANAGED_INTEGRATION=1` makes every failure fatal; without it the suite skips so `npm test` never downloads 75–102 MB. It runs with `DSH_HOME`, `BASEMIND_DATA_HOME`, `BASEMIND_COMMS_DIR`, `BASEMIND_BIN` and `PATH` isolated, and asserts that no `basemind` is resolvable, so a global install can neither stand in for the download nor rescue an incomplete tree.
- **`.github/workflows/managed-binary.yml`.** Cold-cache managed installs on Windows x64, Linux x64 and macOS arm64, with Linux arm64 as a real opt-in (`include_linux_arm64`, default false, declared for both `workflow_dispatch` and `workflow_call`): a `plan` job builds the matrix because `jobs.<id>.if` cannot read the `matrix` context. Each runner's `uname -m` and Node platform/arch are compared verbatim with the matrix entry and with the release target resolved from `lib/upstream.js` instead of trusting the runner label. No `actions/cache`, no pre-unpacked binary, `BASEMIND_BIN` never set, one job-level diagnostics directory, and a failure artifact containing only the small diagnostics JSON and the test summary. `release.yml` now calls it as a `managed-gate` job that the release job `needs`, so a release cannot be published from a commit without that evidence. First fully green run: 2026-11-25, Windows x64 / Linux x64 / macOS arm64 ([run 45538156378](https://github.com/zengjunlin2022/dsh-basemind-plugin/actions/runs/45538156378)).
- **`test/workflows.test.mjs`** statically guards the CI contract without any dependency: no job-level `if` on `matrix`, the managed matrix built by the plan job with arm64 only under the opt-in guard, verbatim `uname` architecture values, no `continue-on-error`/`|| true`/`actions/cache`, no hardcoded BaseMind version or tag, `ci.yml` still invoking `npm test`, and the release gate wired to the managed workflow.
- **`.github/workflows/ci.yml` writes a test summary artifact on failure**, and `.github/workflows/compat.yml` gained a weekly schedule plus an explicit scope statement. Linux arm64 is deliberately not scheduled there: an unschedulable runner label queues indefinitely, so arm64 evidence comes from the managed workflow's opt-in input after a maintainer confirms the label.
- **A DSH Desktop acceptance checklist** (`docs/2026-11-24-basemind-desktop-acceptance-checklist.md`) with executable steps, agent prompts, expected results, PASS/FAIL/NOT RUN rules and rollback, for the parts that need a real GUI session. All items D1–D15 passed on DSH `0.2.2-rc.5` on 2026-11-25 ([acceptance report](docs/2026-11-25-basemind-desktop-acceptance-report.md)).

- **A reproducible A/B effectiveness benchmark (`benchmark/`).** Frozen task prompts and ground truth, a Web API harness that runs one new session per run and records usage, tool sequence, schema/catalog bytes and duration, a rule-based scorer that hides the group label, and a synthetic staged repository for the review task. It is development tooling: it is not in the npm `files` whitelist and its results never enter the repository. Phase 3 Pilot (12 runs) and full (22 runs) results, including the deviations (no B2 GPT pair, several runs over the 400k per-run budget), are in `docs/2026-11-25-basemind-benchmark-report.md`.
- **Official BaseMind skills.** The ten upstream skills (`basemind`, `basemind-cli`, `basemind-code-search`, `basemind-comms`, `basemind-doctor`, `basemind-documents`, `basemind-git-history`, `basemind-multi-agent-room`, `basemind-scan`, `basemind-stats`) ship inside the package and register through `ctx.skills.registerProvider()` at rank 1000, so a user's or project's own copy always wins, the catalog only carries name and description, and the body loads on demand. `scripts/sync-basemind-skills.mjs` regenerates them from a pinned tag; DSH-specific edits live in `skills/.dsh-adapt.json` and every rule must match exactly.
- **A managed, local-first binary manager.** `lib/binary/*` resolves `command` / `BASEMIND_BIN` / `PATH` / the managed cache / the official GitHub release for the pinned version, verifies the published SHA256, unpacks with pure Node (tar.gz and zip, single expected entry, traversal and link entries rejected), installs atomically under `$DSH_HOME/cache/dsh-basemind-plugin/managed-binaries/`, and shares one download across sessions and processes.
- **`lib/upstream.js`** is the single source of truth for the pinned BaseMind version, tag, commit, asset table, checksum file and skill list; CI, release and the compatibility workflow read it instead of hardcoding a version.
- **A bootstrap prompt section** (`lib/prompt/bootstrap.js`) that covers only what BaseMind's own MCP instructions do not: the CLI-only verbs, the fallback to native tools, and workspace semantics. It is empty until a verified binary is ready and contains no timestamp or workspace path.
- **`mcp__basemind__cli`**, an argv-only read-only CLI adapter (`lib/cli-tool.js`) that runs the same verified binary as the MCP relay, with a verb allowlist, a denylist that wins, no shell, no `cwd`/`env`/stdin input, and bounded output.
- **`/basemind-status`**, a human command (`lib/status.js`) that reports whether a BaseMind binary is present, its version, whether it matches, the source, the cache state and what to do next. It does not consume model tokens and does not claim to be a settings page.
- **Six settings** with validated defaults: `binaryDownload` (true), `binaryPolicy` (`exact`), `binaryFallback` (true), `skills` (true), `bootstrap` (true), `cliTool` (true).
- The result envelope now carries MCP `structuredContent` when BaseMind sends one (`{ text, content, isError, structuredContent? }`), so the machine-readable form of a result survives the bridge. BaseMind 0.34.0 sends it for every tool and answers `code_outline`, `code_grep`, `find_files` and `git_diff` with line-oriented text or TOON instead of JSON.
- BaseMind 0.34.0 contract fixtures (`fixtures/basemind-0.34.0-tools.json`, `fixtures/basemind-0.34.0-instructions.txt`) captured from an isolated real binary, plus schema tests that assert the 15 verb tools, the 3 agent tools, the absence of every retired name and lossless normalization of all 18 input schemas.
- `test/integration-legacy.test.mjs`: a version-agnostic smoke test for older binaries (selected with `BASEMIND_BIN`) that asserts only the handshake, dynamic discovery, one safe read and per-root routing.
- `BASEMIND_BIN` and `BASEMIND_REQUIRE_INTEGRATION=1` in both integration suites; with the flag set, a missing binary or an unavailable integration run fails instead of skipping.

### Changed

- **The managed cache moved to layout 2 and a layout-1 cache is re-downloaded once.** A cache hit now requires the recorded tree (binary plus bundled libraries and licence files) to exist with the recorded sizes and the main binary to pass the version probe: the file list is checked with `stat` only, and the binary is re-hashed — against its own `binarySha256`, never against the archive digest — only when its size or mtime differs from the record. A layout-1 cache (a single binary plus the old install record, or no record) is treated as incomplete and replaced atomically on the next start when `binaryDownload: true`; it is never patched in place, so upgrading costs one 75–102 MB download and about 230–320 MB of disk per platform. `binaryDownload: false`, `command`, `BASEMIND_BIN` and a complete official install on `PATH` remain the supported offline paths; a hand-placed single binary in the cache is no longer adopted.
- `/basemind-status` reports the managed cache layout, the recorded file count, whether the main binary is present and the first missing file when the tree is incomplete, within the existing width and redaction rules.
- **An interrupted cache swap no longer loses the cache or leaks a tree.** If the process stopped between parking the previous tree as `.old-<platform>-*` and moving the new one in, the next selection restores the parked tree before reading the cache (no download, works with `binaryDownload: false`) and removes superseded leftovers; a failed restore now logs the parked path at warning level instead of staying silent.
- **The managed cache's completeness rule is now one shared predicate.** `lib/binary/manager.js` gained one internal `managedCacheComplete()` (layout 2, main binary present, every recorded file at its recorded size) used by `/basemind-status` and the parked-tree cleanup; the selection keeps its equivalent async stat gate plus the probe, version and digest checks, so `valid` means "stat-complete before the probe".

- **The plugin now downloads a managed binary by default when no local compatible BaseMind exists.** `binaryDownload: true` is declared explicitly in `cordis.patch.yml`, writes only to the plugin-owned cache under `$DSH_HOME/cache/dsh-basemind-plugin/`, never touches the BaseMind data home or the project, never runs an installer, and degrades to "no tools, diagnostic status" if it fails. Local hits and a valid cache hit still make **zero** network requests. Set `binaryDownload: false` to forbid the download entirely.
- A local BaseMind whose version does not match the pinned target (`exact` by default) is no longer used silently: it is reported, then the plugin continues through the remaining candidates. `binaryPolicy: 'minor' | 'any'` widens acceptance; `binaryFallback: false` stops at an incompatible explicit binary instead of falling through.
- `autoProvision` / `npxSpec` are now the last-resort legacy path and log one deprecation warning; `binaryDownload` covers the normal case with a pinned, checksum-verified version.
- Skills and the CLI adapter are gated on the same verified binary as the MCP tools, so a version mismatch never exposes text that teaches an unavailable verb; `binaryPolicy: 'any'` keeps the MCP bridge but disables both.
- The release and compatibility workflows resolve the BaseMind version from `lib/upstream.js` and CI additionally runs `npm run check:skills`.
- Verified against BaseMind **0.34.0** on Windows. 0.34.0 replaced the mode-dispatch tools with 15 verb tools plus 3 agent tools and removed `graph`, `web`, `shell`, `workspace` and the `agents` tool. Discovery and registration needed no change — the plugin still registers exactly what `tools/list` advertises — but the READMEs, their examples and the integration test were rewritten for the verb surface.
- A fixable failure now keeps its BaseMind code: an `isError` result whose `structuredContent` is `{ error, retryable }` appends `[error=<code>, retryable]` to the message, and a JSON-RPC failure appends `[jsonrpc=<code>]`.
- The READMEs record BaseMind `0.34.0` as the verified version, describe the 15 verb tools, the `basemind://outline/{path}` and `basemind://memory/{key}` resources (`basemind://repo/map` is gone), the repository-group scope of the index and memory stores, and the `comms stop` → `scan` → reopen-session upgrade path.
- The release workflow installs a pinned BaseMind 0.34.0 build and runs the real integration suites with `BASEMIND_REQUIRE_INTEGRATION=1`, so a release can no longer pass on a skipped integration run.
- The version-agnostic smoke test was run against the checksum-verified BaseMind **0.33.0** Windows release and passes, which exercises the `admin { mode: "status" }` fallback that 0.34.0 no longer needs. BaseMind 0.32.0 and every non-Windows run remain unverified.

### Fixed

- **`mcp__basemind__cli` could not start at all in a real DSH runtime.** The tool detached `ctx.subprocess.spawn` from its provider and called it free-standing; DSH's subprocess provider is a class method that reads `this` (it calls `this.selectContainmentMode` before launching), so on DSH 0.2.2-rc.5 every verb failed with `could not start the BaseMind CLI: Cannot read properties of undefined (reading 'selectContainmentMode')`. The tool now binds the provider exactly as `lib/executable.js` and the version probe already did, and `test/cli-tool.test.mjs` asserts that the provider is still the receiver — the assertion that was missing, because the fake was a free-standing function, so the unit suite stayed green while the Desktop run failed.
- **A new session's first turn no longer races the BaseMind relay.** `agent/created` was handled as fire-and-forget, so the host released queued work (the first prompt) while the MCP handshake was still running: turn 1 was assembled with 34 tools, zero `mcp__basemind__*` names, no bootstrap section and a skills catalog without the vendored BaseMind skills, and only turn 2 saw them. The listener now returns the initialization promise the host awaits before releasing queued work (the documented `agent/created` contract), bounded by the new `coldStartTimeoutMs` (default 15000 ms; `0` disables the wait). A timeout, a failed attempt or an aborted creation logs one diagnostic and lets the turn continue exactly as before. Only the first attempt for a given discovery root gates, so `agent-first` still waits for the Agent's own root after the deployment default directory failed; a second Agent created during the handshake waits for the same relay instead of starting another; and a working directory that settles after the budget is still adopted in the background instead of forfeiting the session's tools. The first-ever `binaryDownload` install is **not** covered by that budget — the download alone measured 13.5–55.7 s — so the very first session after a fresh install can still run its first turn without the tools and get them once the background install finishes; later sessions reuse the warm cache and wait only for the handshake.
- **`/basemind-status` could report a cache as valid that the next start would re-download.** The cache snapshot used its own completeness rule, which did not require the recorded `binarySha256`, while the selection does. Both now share one stat-only predicate, so `` `cache` `` facts and the selection can never disagree about what a complete layout-2 install is.
- **An interrupted-swap backup could be deleted before the surviving cache was validated.** `recoverParkedTrees()` removed every other `.old-*` tree as soon as it restored the newest one (and removed all of them whenever the target existed), without checking that the surviving tree was complete — so two crash windows could replace the only intact cache with a re-download. Parked trees are now removed only once the target is a complete layout-2 install; otherwise they are kept as the backup and the next selection or successful install reclaims them.
- **The managed binary install was critically incomplete on every platform.** `installPinned()` extracted only the main executable, so the Windows `basemind.exe` could not load its statically imported `heif.dll` (`STATUS_DLL_NOT_FOUND`, `0xC0000135`; `heif.dll` itself needs `libde265.dll`), and the Linux/macOS binaries could not load their `lib/libheif.so*` / `lib/libheif.1.dylib` dependencies. The licence files and `THIRD_PARTY_LICENSES` were dropped as well, so a re-distributed tree lacked the notices the upstream `ATTRIBUTIONS.md` requires. The installer now extracts the complete release tree with pure Node (main binary, bundled `lib/` libraries, Windows root DLLs, `licenses/**`, `LICENSE`, `ATTRIBUTIONS.md`, `THIRD_PARTY_LICENSES`), verifies the main binary is a regular file at the archive root, applies POSIX modes, probes it, records the installed file list in `install.json` (layout 2: `binary`, `size`, `mtimeMs`, `files[]`) and only then swaps the directory into place atomically. Existing protections are kept (absolute/drive/UNC/`..` names, duplicates, links/devices, encrypted zip, zip64, entry-count and size limits, header checksums, declared-size checks) and every destination path is additionally resolved inside the staging directory.
- **CI test harness:** `test/index.test.mjs` no longer copies `fixtures/fake-basemind.sh` into `os.tmpdir()`. The script resolves its sibling `fake-mcp-server.mjs` / `fake-basemind-cli.mjs` from `$BASH_SOURCE`, so the copy answered `--version` but died with `MODULE_NOT_FOUND` on `serve`, which made three Ubuntu-only tests time out (three × 15 s). It runs in place from its git mode `100755`, and a POSIX preflight assertion now fails in milliseconds with an actionable message if the exec bit is ever lost.

- `test/integration.test.mjs` no longer pins the nine 0.29.3 tool names and the old `mode` calls (`admin { mode: status }`, `code { mode: files }`). It polls `index_status` until `indexing` clears before the read tools run, because a fresh `BASEMIND_DATA_HOME` starts with an empty index and `index_rescan {}` exceeds the tool timeout on a cold cache. It now also covers `code_read`, an unknown-argument error and a retired tool name.

## [0.1.6] - 2026-11-10

### Changed

- Verified against BaseMind **0.32.0** on Windows; no plugin change was required. The relay launches `basemind serve`, completes the MCP handshake (`2025-06-18`), registers the nine tools and both resources (`basemind://status`, `basemind://repo/map`) discovered at runtime, and resolves the workspace root from the session's working directory as before. BaseMind 0.32.0 raised its own Python floor to 3.11, upgraded dependencies (`rmcp` 3.9, `oxc_*` 0.157, `toml` 1.2, `crawlberg` 1.12.4, `tree-sitter-language-pack` 1.24) and bumped `RELEASE_MINOR` 31 → 32, so its next scan re-extracts every indexed file; the tool names, modes and resources the plugin consumes are unchanged.
- The compatibility table in both READMEs now records BaseMind 0.32.0 as the verified version.

## [0.1.5] - 2026-11-02

### Changed

- Verified against BaseMind **0.31.1** on Windows; no plugin change was required. The relay launches `basemind serve`, completes the MCP handshake, registers the nine tools and both resources (`basemind://status`, `basemind://repo/map`) discovered at runtime, and resolves the workspace root from the session's working directory as before. BaseMind 0.30.0–0.31.1 changed index, cache and storage internals only; the tool names, modes and resources the plugin consumes are unchanged.
- The compatibility table in both READMEs now records BaseMind 0.31.1 as the verified version.

### Added

- `CHANGELOG.md`, also included in the npm tarball.

## [0.1.4] - 2026-10-30

### Added

- One-command releases: `npm run release` / `release:minor` / `release:major` bump the version, tag it and push, and the `preversion` hook runs the full verification first.
- The GitHub Release body is generated from the tag range (commit list, npm link, compare link) instead of `--generate-notes`, and an existing Release is updated in place.

## [0.1.3] - 2026-10-30

### Fixed

- The release workflow's post-publish registry check is best effort: a registry edge that has not propagated yet no longer fails an otherwise successful `npm publish`.

## [0.1.2] - 2026-10-30

### Changed

- CI and release commands moved into npm scripts (`check`, `check:pack`, `verify`, `pack`, `test:watch`), with a dedicated `scripts/check-syntax.mjs` replacing the workflow's shell glob.
- Node.js requirement raised to `>= 24.20.0` and pinned with Volta.
- Package description and keywords updated to describe the bundle more accurately.

## [0.1.1] - 2026-10-30

### Added

- English and 繁體中文 READMEs, an MIT license and `.gitignore`.
- GitHub Actions CI (Ubuntu and Windows, Node 24.20.0) and a tag-driven release workflow: tests, bundle checks, `npm publish` with trusted publishing and provenance, then a GitHub Release with the tarball and `SHA256SUMS.txt`.
- Bundle manifest and tarball checks. DSH compatibility is now declared through `engines.dsh`, the field DSH actually reads.

## [0.1.0] - 2026-10-30

### Added

- Initial release: a workspace-aware BaseMind MCP bridge for DeepSeek Harness. One relay per workspace root, tools discovered from `tools/list`, BaseMind's server instructions exposed as a system-prompt section, its MCP resources re-exported as the `basemind` resource server, and a `cd` inside a session switching the active workspace without a restart.

[Unreleased]: https://github.com/zengjunlin2022/dsh-basemind-plugin/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/zengjunlin2022/dsh-basemind-plugin/compare/v0.1.6...v0.2.0
[0.1.6]: https://github.com/zengjunlin2022/dsh-basemind-plugin/compare/v0.1.5...v0.1.6
[0.1.5]: https://github.com/zengjunlin2022/dsh-basemind-plugin/compare/v0.1.4...v0.1.5
[0.1.4]: https://github.com/zengjunlin2022/dsh-basemind-plugin/compare/v0.1.3...v0.1.4
[0.1.3]: https://github.com/zengjunlin2022/dsh-basemind-plugin/compare/v0.1.2...v0.1.3
[0.1.2]: https://github.com/zengjunlin2022/dsh-basemind-plugin/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/zengjunlin2022/dsh-basemind-plugin/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/zengjunlin2022/dsh-basemind-plugin/releases/tag/v0.1.0
