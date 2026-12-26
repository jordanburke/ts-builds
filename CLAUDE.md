# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is a TypeScript library template designed to be cloned/forked for creating new npm packages. It provides standardized build scripts, modern tooling, and ESM-only output.

**Template Usage**: See STANDARDIZATION_GUIDE.md for instructions on applying this pattern to other TypeScript projects.

## Development Commands

### Pre-Checkin Command

- `pnpm validate` - **Main command**: Format, lint, test, and build everything for checkin
- `pnpm run ci` - The same chain check-only (`format:check`, `lint:check`), never writing; what CI runs. `ts-builds ci` derives it from `validate` (`deriveCiChain` in `src/cli/config.ts`)

### Formatting

- `pnpm format` - Format code with oxfmt (write mode)
- `pnpm format:check` - Check formatting without writing

### Linting

- `pnpm lint` - Fix lint issues with Oxlint (write mode)
- `pnpm lint:check` - Check lint without fixing

### Testing

- `pnpm test` - Run tests once
- `pnpm test:watch` - Run tests in watch mode
- `pnpm test:coverage` - Run tests with coverage report
- `pnpm test:ui` - Launch Vitest UI for interactive testing

### Building

- `pnpm build` - Production build (outputs to `dist/`)
- `pnpm build:watch` - Watch mode build
- `pnpm dev` - Development build with watch mode (alias for build:watch)

### Analysis

- `pnpm build && node dist/cli.js size` - Report bundle sizes (raw + gzip)
- `pnpm build && node dist/cli.js doctor` - Package health check
- `pnpm build && node dist/cli.js changelog` - Generate changelog from conventional commits

### Publishing (Tag-based Release)

Releases are automated via GitHub Actions. To publish a new version:

1. Update version in `package.json`
2. Commit with message like `chore: bump version to X.Y.Z`
3. Create and push a git tag: `git tag -a vX.Y.Z -m "vX.Y.Z" && git push origin main --tags`
4. GitHub Actions will automatically:
   - Check the tag matches `package.json`'s version and pick the npm dist-tag
   - Run validation
   - Publish to npm with provenance
   - Create a GitHub Release with auto-generated notes

A prerelease version such as `4.6.0-next.0` publishes to the dist-tag named by its first
prerelease identifier (`next`) and is marked a prerelease on GitHub, so it never moves `latest`.
A stable version passes no `--tag`, on purpose: npm then applies `latest` itself and refuses to move
it back to a lower version, which an explicit `--tag latest` would skip. See RELEASE.md.

**Workflows**:

- `publish.yml` - Triggers on `v*` tags, publishes to npm

Releases are **manual, tag-based only**. Dependency-update PRs (Dependabot) merge
to `main` without publishing; cut a release yourself by bumping the version and
pushing a `v*` tag when you want one. Push tags from a local/PAT credential — a tag
pushed by GitHub Actions' `GITHUB_TOKEN` will **not** trigger `publish.yml` (GitHub's
recursion guard), so it would bump-and-tag without ever publishing.

### Type Checking

- `pnpm ts-types` - Check TypeScript types with tsc

## Architecture

### Build System

- **tsdown**: Primary build tool configured in `tsdown.config.ts`
- **Dual Output Directories**:
  - `lib/` - Development builds (NODE_ENV !== "production", used during `pnpm dev`)
  - `dist/` - Production builds (NODE_ENV === "production", used for publishing)
- **Format Support**: ESM-only output (`.js` with `"type": "module"`)
- **TypeScript**: Auto-generates `.d.ts` declaration files
- **Environment-Based Behavior**:
  - Production: minified, no watch
  - Development: source maps, watch mode, faster builds

### Testing Framework

- **Vitest**: Modern test runner with hot reload and coverage
- **Configuration**: `vitest.config.ts` with Node.js environment
- **Coverage**: Uses v8 provider with text/json/html reports

### Code Quality Tools

- **Oxlint**: the default linter; presets in `src/oxlint-presets.ts`, checked against the ESLint twins in `eslint.config.{base,fp,functype}.js`
- **Own lint config**: this repo lints its own `src/` with the functype preset (`oxlint.config.ts` re-exports the built preset, so bootstrap before you lint), and `ts-builds.config.json`'s validate chain runs `lint:check` with `lint.maxWarnings: 0`, so any functype rule warning or error fails `pnpm validate` and CI. `tsconfig.json` (this repo's own, not the published `tsconfig.base.json`) turns on `noUncheckedIndexedAccess`, which is what makes record lookups typed as possibly missing. `test/` is not linted by the chain.
- **oxfmt**: the default formatter, with `oxfmt-config.json`
- **Import Sorting**: Automatic import organization via `simple-import-sort`

### Package Configuration

- **Entry Points**: Main source in `src/index.ts`, builds all files in `src/**/*.ts`
- **Exports**: ESM imports with proper type definitions
- **Publishing**:
  - Configured for npm with public access
  - Both `lib/` and `dist/` directories are published (see package.json "files" field)
  - `prepublishOnly` hook ensures full validation before publish

### TypeScript Configuration

- **Strict Mode**: Enabled with some pragmatic exceptions:
  - `noImplicitAny: false` - Allows implicit any for flexibility
  - `strictPropertyInitialization: false` - Relaxed for constructor properties
- **Target**: ESNext for modern JavaScript features
- **Output**: TypeScript only emits declaration files; tsdown handles transpilation

## CLI Usage

This package includes a CLI for initializing projects and managing dependencies.

### Commands

```bash
npx ts-builds          # init (default) - create pnpm-workspace.yaml, and oxlint.config.ts if missing
npx ts-builds help     # show help and usage
npx ts-builds info     # list bundled packages
npx ts-builds cleanup  # remove redundant deps from package.json
npx ts-builds cleanup --yes  # auto-confirm removal
```

### Bundled Packages

The CLI's `info` command shows the packages bundled with this config that users don't need to install:

- oxlint, oxlint-tsgolint, oxfmt, typescript, vitest
- @vitest/coverage-v8, @vitest/ui
- ts-node

### Local Development

```bash
# Build first, then test
pnpm build
node dist/cli.js help
node dist/cli.js info

# Or link globally
pnpm link --global
ts-builds help
```

### CLI Architecture

- **Source**: `src/cli.ts` - TypeScript CLI source
- **Output**: `dist/cli.js` - Compiled CLI with shebang
- **Published files**: `dist/` included in npm package
- **Commands**: help, info, cleanup, init (default)

Peer dependencies: `tsdown` (for library builds) or `vite` (for SPA builds) - both optional

### CLI Configuration

Create `ts-builds.config.json` in your project root to customize behavior:

```json
{
  "srcDir": "./src",
  "testDir": "./test",
  "lint": { "maxWarnings": 0 },
  "validateChain": ["format", "lint", "typecheck", "test", "build"]
}
```

**Configuration Options:**

| Option                  | Type     | Default                                            | Description                                                    |
| ----------------------- | -------- | -------------------------------------------------- | -------------------------------------------------------------- |
| `srcDir`                | string   | `"./src"`                                          | Source directory for linting                                   |
| `testDir`               | string   | `"./test"`                                         | Test directory                                                 |
| `buildMode`             | string   | `"tsdown"`                                         | Build tool: `"tsdown"` (libraries) or `"vite"` (SPAs)          |
| `lint.tool`             | string   | `"oxlint"`                                         | `"eslint"` lints with the ESLint the project installs          |
| `format.tool`           | string   | `"oxfmt"`                                          | `"prettier"` formats with the Prettier the project installs    |
| `lint.useProjectEslint` | boolean  | `false`                                            | Spawn `npx eslint`, for another ESLint major; implies "eslint" |
| `lint.includeTests`     | boolean  | `false`                                            | Also lint `testDir`, when it exists. A later major turns it on |
| `lint.maxWarnings`      | number   | unset                                              | Fail lint past this many warnings, as `--max-warnings`         |
| `validateChain`         | string[] | `["format", "lint", "typecheck", "test", "build"]` | Commands to run for validate                                   |
| `commands`              | object   | `{}`                                               | Custom commands                                                |
| `chains`                | object   | `{}`                                               | Named command chains                                           |

**ESLint and Prettier** are optional peer dependencies. A project that keeps them sets `lint.tool` and `format.tool`, and installs what `ESLINT_INSTALL` in `src/cli/eslint-preset.ts` lists.

**Using Vite for SPAs/React Apps:**

Set `buildMode: "vite"` to use Vite instead of tsdown for builds:

```json
{
  "srcDir": "./src",
  "buildMode": "vite"
}
```

With Vite mode:

- `ts-builds build` → cleans `dist/` via `fs.rm`, then `vite build`
- `ts-builds dev` → `vite` (dev server with HMR)
- `ts-builds preview` → `vite preview`

Requires `vite` as a peer dependency instead of `tsdown`.

### Format internals

With `format.tool: "prettier"`, `ts-builds format` passes its own `prettier-config.cjs` via `--config`, but **only** when
the consumer has no prettier config of their own. `consumerHasPrettierConfig` walks from the cwd to
the filesystem root checking every filename prettier discovers plus a `package.json` `prettier`
key; the ancestor walk is what keeps a monorepo package inheriting the workspace root's config
instead of being overridden. An explicit `--config` disables prettier's discovery entirely, which
is why the guard has to be there. Helpers live in `src/cli/commands/build.ts` and are exported for
tests.

This closes a gap where a consumer with no config silently got prettier's stock defaults (80
columns, semicolons) rather than ts-builds' house style. Note it does not change array wrapping —
prettier fill-packs arrays at any width, and `objectWrap: "preserve"` has no array equivalent.

### Build internals

`ts-builds build` cleans `dist/` via Node's `fs.rm` (with retry on transient Windows errors `EBUSY`/`EPERM`/`ENOTEMPTY`/`EMFILE`) and passes `NODE_ENV=production` through `spawn`'s `env` option — the parent process's env is never mutated, so the helpers are safe to import into long-lived runners. No shelled-out `rimraf` or `cross-env`; consumers do not need to hoist those binaries in `pnpm-workspace.yaml`.

The `cleanDir` helper lives in `src/cli/commands/build.ts` and is exported for tests. Retry delays: `[100, 250, 500, 1000]` ms.

**Module layout (no circular imports):**

- `src/cli/process.ts` — spawn primitives (`runCommand`, `runShellCommand`, `runSequence`) with `cwd` + `env` options.
- `src/cli/commands/build.ts` — single-command handlers (`runFormat`, `runLint`, `runBuild`, …) + `cleanDir`. Imports `process.ts` + `lint-report.ts`.
- `src/cli/runner.ts` — chain orchestration (`getBuiltinCommands`, `runChain`, `runValidate`). Imports `runBuild`/`runFormat`/`runLint` statically and dispatches the `build`/`format`/`lint`/`lint:check` builtins through them via an internal `runFn` shape (not exposed in user config).

### Lint reporting & aggregation

`runLint` (`src/cli/commands/build.ts`) has three paths. All but the last write the sidecar and share its exit codes:

- **Oxlint (the default)** — `lintWithOxlint` runs `oxlint -f json` and turns the diagnostics into ESLint-shaped results (`src/cli/oxc.ts`).
- **ESLint (`lint.tool: "eslint"`)** — runs the ESLint the project installed, via its **Node API** (`import("eslint")` resolves through ts-builds' optional peer). One pass yields the stylish human output (via `loadFormatter`) **and** exact counts, which are written to a per-package sidecar `.ts-builds/lint-report.json`. `--fix` calls `ESLint.outputFixes`. stdout is drained (`writeAll`) before returning so the tail isn't truncated on a pipe under a task runner. Exit codes are **returned, never `process.exit`ed** (it runs in-process inside the `validate` chain): `1` iff `errorCount>0` or warnings exceed `lint.maxWarnings` (`lintExitCode`), `0` otherwise, `2` on a thrown config/no-files error — and a `fatal:true` sidecar is written so a stale prior report can't green-light CI. An invalid `lint.maxWarnings` (`maxWarningsProblem`) returns `2` before linting, on every path, and on the first two writes the `fatal` sidecar too, so an older passing report can't green-light `lint:summary`. `lint:summary` doesn't apply the limit; it gates on errors and fatal reports. The project path passes the limit as `--max-warnings`.
- **Project (`useProjectEslint: true`)** — keeps the `npx eslint` spawn; writes **no** sidecar and prints no warning (those packages just don't appear in the summary).

`src/cli/lint-report.ts` owns the `LintReport` type + write/build helpers (imports `config.ts` only — no cycle). `src/cli/commands/lint-summary.ts` owns `ts-builds lint:summary`: a hand-rolled recursive walk (not experimental `fs.glob`) finds every `.ts-builds/lint-report.json` (skips `node_modules`/`dist`/`lib`/`coverage`/hidden dirs, no symlinks), aggregates, prints a padded table + grand total, and exits nonzero iff aggregate errors > 0, any package is `fatal`, **or zero sidecars were found** (an empty sweep must not pass CI). It re-runs nothing — pure reads. The pure functions (`findLintReports`, `aggregateLintReports`, `formatLintSummaryTable`, `lintSummaryExitCode`) are exported for tests.

The sidecar dir `.ts-builds/` is in the bundled `.prettierignore` (else `format:check` reformats the machine JSON, which has no trailing-newline contract) and the repo `.gitignore`. Consumers declare `outputs: [".ts-builds/**"]` in `turbo.json` so cache hits restore the report, and run `turbo run lint --continue` for a full sweep (Turbo's default `--continue=never` cancels remaining tasks on first failure).

### Bootstrap script

`package.json` `scripts.bootstrap` is `rimraf dist && tsdown`. This is the only spot in the repo that still shell-outs to `rimraf` — and it must, because it runs _before_ the CLI exists to clean `dist/` via `fs.rm`. `rimraf` is kept in `devDependencies` (not runtime `dependencies`) so it does not propagate to consumers' install graphs.

### pnpm 11

This repo is pinned to pnpm 11 via the `packageManager` field. Settings live in
`pnpm-workspace.yaml`, NOT `.npmrc` (auth/registry only under pnpm 11) or the
`package.json` `pnpm` field (no longer read by pnpm 11). The relocated settings
are `overrides`, `peerDependencyRules`, and `publicHoistPattern`.

pnpm 11 secure defaults are intentionally left ON:

- `minimumReleaseAge` (1 day) — pnpm refuses dependency versions published less
  than 24h ago. CI installs from the committed `pnpm-lock.yaml`, so pinned
  versions are unaffected; this only bites a fresh `pnpm add` or a lockfile
  re-resolution of a just-published package. One-off override:
  `pnpm install --config.minimumReleaseAge=0`.
- `strictDepBuilds` (true) — installs fail on un-approved dependency build
  scripts. Approve specific packages via an `allowBuilds` map in
  `pnpm-workspace.yaml`; do not disable the protection globally.

### functype enforcement

`ts-builds/eslint` keeps its meaning (the base, no functype rules), so the default moved instead:
`init` scaffolds `oxlint.config.ts` with `ts-builds/oxlint-functype`, and `config` writes
`lint.maxWarnings: 0`. `init` never edits an existing config. It counts one above it as the
project's own only up to the workspace root.

`doctor` has two checks (`src/cli/functype-checks.ts`), run only when `functype` is in
`dependencies` or `peerDependencies`. Both are errors:

- **Preset** (`src/cli/eslint-preset.ts`): the nearest config of the linter `lint.tool` names, looking up as it does,
  imports the base preset and neither the functype one nor `eslint-plugin-functype`. Imports come from TypeScript's
  `preProcessFile`, not a regex, so a preset named in a comment doesn't count, and relative imports
  are followed, with or without an extension. `ts-builds/eslint-fp` alone is not reported.
- **Major** (`src/cli/functype-target.ts`): the declared range must allow the major each installed
  tool targets. ts-builds' target is its own `functype` dependency. eslint-plugin-functype declares
  none, so its version decides: below 2.200 is functype 1. A new plugin line for functype 3 needs a
  line there and in `TS_BUILDS_FOR_FUNCTYPE`. Both tools are checked because ts-builds 4.7's
  `^2.127.0` range also accepts the functype 2 plugin. A range that can't say (`*`, `catalog:`,
  `workspace:`) falls back to the installed functype, and with nothing to compare it warns.

### pnpm 11 checks

`ts-builds doctor` reports pnpm 11 readiness: it flags `public-hoist-pattern[]`
lines in `.npmrc` and a `package.json` `pnpm` field (both ignored by pnpm 11).
`ts-builds doctor --fix` migrates them to `pnpm-workspace.yaml` (`publicHoistPattern`,
`overrides`, `peerDependencyRules`), strips the inert `.npmrc` lines, and prunes the
`pnpm` field. Exotic `pnpm` keys (e.g. `packageExtensions`) and pre-existing target
keys are reported for manual migration rather than altered.

Run from a workspace package (a directory with a `pnpm-workspace.yaml` above it but
none of its own), `--fix` refuses any write: it changes nothing and reports one
`manual` action naming the workspace root. pnpm reads these settings only from the
root's `pnpm-workspace.yaml`, and a stray one inside a package can make pnpm treat the
package as its own root. Moving a package's settings up to the root is not automated,
because it could switch on settings that are inert today (a package's
`pnpm.overrides`, say). Steps that write nothing — a skipped release-age probe, a key
left for manual migration — report as usual, and with nothing at all it prints
"Nothing to migrate". The guard sits in `migratePnpm11` after every step is computed
and before the single write, keyed on whether `ws` changed or any source mutation is
pending.

`doctor` also warns about a stray `pnpm-workspace.yaml` (#210): one in a directory
that has a `package.json` and that the nearest workspace root above lists in its
`packages:` globs. Older `--fix` runs left such files. Verified on pnpm 11.27.0 and
12.15.0: from the root, pnpm keeps the package as a member and ignores the nested
file's settings (pnpm 12 warns about it itself); run from the package, pnpm treats it
as a separate workspace, ignoring the root's settings and `packageManager` pin and
writing its own `pnpm-lock.yaml`. Run from the package, `doctor` reports that package;
run from a root with a `packages:` key, it walks the tree (skipping hidden directories,
`node_modules` and symlinks, and not descending below a nested file) and reports each
listed package. A nested file in an unlisted directory is a separate workspace and is
not reported. `--fix` never deletes the file, and refuses to write from a stray
package, with its own message. Globs are matched by `isListedPackage`, a small
hand-written matcher for pnpm's documented forms (`*`, `**`, `?`, leading `!`),
because `path.matchesGlob` is experimental on Node 22.

`doctor` also surfaces the two pnpm 11 supply-chain settings that need judgment:

- **`minimumReleaseAge` violations** — a `minimumReleaseAge` check shells out to a
  `pnpm install --lockfile-only` probe (works on pnpm 11 and 12; pnpm 12 removed the
  `--resolution-only` flag used before 4.0.2). pnpm rewrites `pnpm-lock.yaml` during
  the probe and, in its default lenient mode, writes the violating packages into
  `pnpm-workspace.yaml` itself, so the probe snapshots both files — in the package
  and at the workspace root — and restores them byte-for-byte; `doctor` never leaves
  either changed. The parser reads both of pnpm's output shapes: the strict-mode
  `<pkg>@<ver> was published ... minimumReleaseAge` lines and the lenient-mode list
  headed `Added N entries to minimumReleaseAgeExclude`. pnpm 12 wraps the strict lines
  at 80 columns (it ignores `COLUMNS`) and breaks after hyphens too, splitting dates
  and package names mid-token, so hyphen breaks are rejoined and whitespace collapsed
  before matching. It also diffs the snapshotted `pnpm-workspace.yaml` files against
  what pnpm left before restoring them, because pnpm 12 run from a workspace package
  adds the entries to the root file without printing them. pnpm writes scoped entries
  single-quoted, so `readReleaseAgeExcludeEntries` strips both quote styles. A
  too-new version already pinned in `pnpm-lock.yaml` is not re-resolved by
  `--lockfile-only`; pnpm's lockfile verification reports it instead
  (`ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION`, same per-entry wording). Limit: pnpm
  caches a passing verification per machine and reuses it for the same lockfile, so
  after a lenient install has recorded a pass on this machine, `doctor` reports ready
  while a cold-cache CI runner fails the same install (reproduced on 11.27.0 and
  12.15.0). The parser's
  test fixtures are real captured pnpm 11.27.0 / 12.15.0 output in
  `test/fixtures/pnpm-release-age/` — keep them real; hand-written short unscoped
  names hid the wrapping and quoting bugs. If pnpm is absent the probe degrades
  quietly; if pnpm fails without reporting a violation, `doctor` warns that the check
  could not run rather than reporting ready. Each flagged `pkg@version` is surfaced
  with a suggested `minimumReleaseAgeExclude` line. `--fix` appends/merges those
  entries into `pnpm-workspace.yaml` — pinned
  `pkg@version` for third-party deps with no aged-enough alternative, bare names for
  first-party libs (`ts-builds`, `functype`, `functype-*`). Run from a workspace
  package, `--fix` writes nothing (see above).
- **`allowBuilds` gaps** — a static check (no install) compares a curated known-safe
  set (`esbuild`) present in `pnpm-lock.yaml` against the `allowBuilds` keys already
  in `pnpm-workspace.yaml`; an undecided build script (hard-errors as
  `ERR_PNPM_IGNORED_BUILDS` under `strictDepBuilds`) is flagged with a suggested
  `allowBuilds.esbuild: false` (esbuild's binary ships via `@esbuild/<platform>`
  optional deps; its build script is not needed). `--fix` writes/merges that map.

Both `--fix` additions preserve existing `pnpm-workspace.yaml` content, never
duplicate a top-level key, and are idempotent. The release-age detection lives
behind an injectable probe (`PnpmReleaseAgeProbe`) for testability.

### Oxlint and oxfmt

They are the defaults, over `lint.tool: "eslint"` and `format.tool: "prettier"`. `src/cli/oxc.ts` finds and runs it, and
`src/oxlint-presets.ts` holds the three presets.

- **The tools are dependencies, and ESLint and Prettier are optional peers.** A project's own copy of Oxlint or
  oxfmt wins (`packageJsonOf`). Nothing here may depend on a package with a required `eslint` peer, because npm and
  pnpm would install ESLint for everyone. `test/packed-install.spec.ts` installs the tarball and checks.
- **`eslint-plugin-simple-import-sort` is built into `dist`** for that reason: its `eslint` peer is required. Its
  license goes in the banner (`tsdown.config.ts`).
- **`OXLINT_TSGOLINT_PATH` is set for Oxlint** (`oxlintEnv`). Oxlint looks for tsgolint only in the project's
  `node_modules/.bin`, where pnpm doesn't put ours.
- **The functype plugin finds TypeScript 7.1** as `@typescript/native`, from the project and then from its own
  folder, which works through pnpm's default hoisting into `node_modules/.pnpm/node_modules`. A project with
  `hoist: false` has to install it.
- **The optional lint peers have the range `*`.** npm refuses to install when an optional peer's range doesn't fit, even
  for a project that uses that package on its own. It also checks that peer's own peers, so `eslint-config-functype`,
  which needs ESLint 10, can't be one: its rules are copied into `dist` as data (`src/eslint-functype-rules.ts`). Nor can
  `eslint-import-resolver-typescript`: `createBoundaries` loads it from the architecture's `rootDir`. `createBoundaries` checks its plugin's exact version instead.
- **`typecheck` and `compile` run the project's `typescript` by path** (`src/cli/typescript.ts`), because npm links the
  `tsc` of `@typescript/native` over it. A project that lists `@typescript/native` itself gets whatever `tsc` is on PATH.
- **Two linters' configs with no `lint.tool` is an error** (`twoLintConfigs`), and so is a Prettier style of the
  project's own beside an oxfmt config.
- **oxfmt is pinned exactly.** Before 1.0, a minor can change the style.
- **An ESLint config with no Oxlint config is an error** that says how to move or how to stay. Linting with a
  preset would silently drop the project's rules.
- **The presets are lists, checked against ESLint.** Loading ESLint to derive them would cost more than the
  lint. `test/oxlint-presets.spec.ts` compares them with what ESLint computes, so a dependency bump that adds
  a rule fails there. Add the rule, or list it in `NOT_IN_OXLINT` with the reason.
- **`jsPlugins` are absolute paths,** because Oxlint resolves a plugin from the project.
- **No Oxlint config is an error.** Oxlint would run its own defaults and pass.
- **oxfmt with someone's own Prettier config is an error.** It would drop their style without a word.

### Architecture boundaries (#239, preview)

`ts-builds/architecture` (`src/architecture.ts`) exports `defineArchitecture`, which validates
a consumer's policy against the disk and resolves each workspace's allowed workspaces, declared
externals and tsconfig. `ts-builds/eslint-boundaries` (`src/eslint-boundaries.ts`) exports
`createBoundaries`, which turns it into eslint-plugin-boundaries 7 flat config, plus the
`ts-builds/no-boundaries-disable` rule. The `pnpm-workspace.yaml` readers both use live in
`src/pnpm-workspace-yaml.ts`, shared with the pnpm 11 doctor checks.

Each forced setting exists because its default passes silently, reproduced in a scratch
workspace first. Mutating each one in `src/eslint-boundaries.ts` and rebuilding makes the specs
fail, with one exception, noted under the resolver:

- **`boundaries/root-path`** is the absolute `rootDir`. The default is `process.cwd()`: run from a
  workspace, `boundaries/dependencies` reported nothing.
- **Elements** are `<dir>/src` and `<dir>/test`. At the workspace root, a declared external in the
  workspace's own `node_modules` counted as inside the element.
- **The TypeScript resolver** gets every workspace's tsconfig, so `paths` aliases resolve; the
  fixture's `apps/api` alias guards it. The default resolver classified every workspace import as
  external. `noWarnOnMultipleProjects` keeps the resolver quiet, and the spec fails on its
  "Multiple projects found" warning.
- **The resolver is keyed by its absolute path** from `createRequire`, so it never depends on the
  consumer being able to require it by name. This is the one mutation that survives: a bare
  `typescript` key also works under pnpm, because pnpm's built-in compatibility database links
  `eslint-import-resolver-*` packages into `eslint-module-utils` as optional peers. The absolute key
  doesn't rely on that.
- **`files`** is `BOUNDARY_FILES`, unanchored. A root-anchored glob stops matching when a
  workspace's own `eslint.config.js` re-exports the root, since ESLint resolves `files` against
  the loading config's directory.
- **`default: "disallow"`, `checkAllOrigins` and `checkUnknownLocals`** are on. With the default
  resolver and `checkAllOrigins` off, the fixture reported nothing at all. `checkUnknownLocals`
  catches an import of a local file outside every workspace.
- **Tests:** `boundaries/files` tags `<dir>/test/**` and `<dir>/src/**/*.{test,spec}.*` with the
  category `test`, scoped per workspace so a `src/test/` directory isn't tagged. v7 deprecates
  element `mode`, and a file glob in folder mode doesn't match. A `disallow` keeps source files
  from importing test files.
- **`deny`** expands a core-module entry to both spellings (`fs` and `node:fs`), because the plugin
  matches a module source literally. It's placed last, since later policies override earlier ones.
- **`unrs-resolver` `^1.13.0`** is a dev dependency, though nothing imports it. The resolver
  asks for `^1.7.11`, and 1.12.x has a `postinstall` script, so an install that lands on 1.12.x
  fails every pnpm version's strict build check with `ERR_PNPM_IGNORED_BUILDS`. 1.13.0 has no
  script, and the dev dependency pulls it into the graph. It was a dependency while the resolver was one; now
  consumers install the resolver, and a fresh install gets 1.13 or later.
- **`ts-builds/no-boundaries-disable`** reads directives from ESLint's own parse,
  `sourceCode.getDisableDirectives()` and `sourceCode.applyInlineConfig()`, never from the
  comment text. Five review rounds each found a comment shape a hand parser or text scan missed:
  quoted names, no commas, arrays, braces, a `--` inside a value, and backslash escapes in a
  quoted name. ESLint decodes all of them before applying the comment. The raw text is still
  scanned as well, so a guarded name in a disable's `-- reason` is reported. Don't go back to
  parsing comments by hand.
- **`ownDirs`** (#245) are elements of their own type, `<name>:ownDirs`, and a policy lets only
  that workspace import them. Giving them the workspace's own type would let every workspace whose
  `allow` names it in too. ESLint doesn't lint their files: `BOUNDARY_FILES` must stay unanchored,
  and an unanchored `**/drizzle/**` would hit every workspace's folder of that name. depcruise
  checks their imports instead (below).
- **`testPolicy.allowRootFiles`** files carry the `allowed-root-file` file category, and only test
  files may import them, only while they sit in no element (`isUnknown`). `defineArchitecture`
  expands globs itself, with the same matcher as `packages:`, so the plugin gets one path per file.
  A path is only literal to picomatch, the plugin's matcher, if it has none of `* ? [ ] { } ( ) ! \`
  (`PATTERN_CHARS`): `tool(s).mjs` is a group that also matches `tools.mjs`. Review found that, so
  every path handed to the plugin is checked: listed files, files a glob expands to, `ownDirs`
  folders and workspace folders. A literal path matches only that path: `tooling.config.mjs`
  doesn't tag `scripts/tooling.config.mjs`, and the fixture pins it. Entries must also name the
  path as it is on disk (`onDisk`, real case and through symlinks, relative to the real root),
  because both tools match the real path.
- **Messages for a local file in no element** come from two `disallow` policies placed first in
  each workspace's list, so any later `allow` overrides them; the test one overrides the source
  one. They're scoped to `origin: "local"`, so an undeclared external keeps the plugin's own
  message. `{{to.file.path}}` is empty for a path that doesn't resolve, so a `{{#if}}` falls back to
  `{{dependency.source}}`.

`test/fixtures/architecture` is an on-disk pnpm workspace. Its "registry" packages are local
`file:` packages, so installing it needs no network. Vitest's global setup
(`test/setup-fixtures.ts`) installs it frozen once, before any spec runs: per-spec installs raced
the packed spec copying the fixture. `test/architecture.spec.ts` lints it through the built
package in child processes with real working directories.
An in-process `cwd` option doesn't move `process.cwd()` and gave a false green. The spec covers:

- one seeded violation per import form, each reported exactly once;
- runs from the root and from inside workspaces, with and without workspace configs that
  re-export the root;
- a `--classify` snapshot of how every import is classified;
- a `--cwd-root` harness check that the working directory really varies.

`test/architecture-packed.spec.ts` packs ts-builds and installs the tarball into a copy of the
fixture outside the repo, with the ESLint packages a consumer installs and nothing hoisted. Inside the repo, Node
walks up into this repo's `node_modules`, so only the packed install shows a consumer needs
nothing else. Both specs check against `EXPECTED` in `test/architecture-expected.ts`, so the
packed spec doesn't depend on the in-repo install. Its consumer install has no lockfile and
resolves ts-builds' dependencies on every run, from the store when they're cached. The root
`vitest.config.ts` excludes `test/fixtures/**`, since fixture test files are data.

`ts-builds/depcruise` (`src/depcruise.ts`) exports `createDepcruise` and `runDepcruise`, and
`ts-builds depcruise` (`src/cli/commands/depcruise.ts`) runs it on the nearest
`architecture.{mjs,js,ts}`. dependency-cruiser is imported dynamically, so other commands don't
load it. It owns only transitive `deny` reach, runtime cycles and an integrity rule; it has no
`allowed` list, so direct edges stay with ESLint. What each forced setting guards, all probed in a
scratch copy of the fixture first:

- **`validate: true` and `ruleSet`** are passed to `cruise()` directly. Without `validate` there
  are no violations at all, and the default reporter returns exit code 0 regardless, so
  `runDepcruise` counts error-severity violations itself and returns 0, 1 or 2.
- **`baseDir`** is the real path of `rootDir`, and the entries (`<dir>/src`, `<dir>/test`) are
  relative to it. Without it, a run from a subdirectory crashed or matched nothing. It must be the
  real path: dependency-cruiser follows a workspace symlink to its real path, so under a symlinked
  root (macOS `/var` is `/private/var`) modules reached through another workspace became `../..`
  paths no rule matched. The `types`-condition spec runs under `tmpdir()` and guards it.
- **`exportsFields` and `conditionNames`**: dependency-cruiser's default `exportsFields` is empty
  and enhanced-resolve's default `conditionNames` is empty, so workspace packages (and `@fx/db`'s
  conditional `exports` in the fixture) don't resolve without them. `types` is left out on
  purpose: with it, `{ "types": "./dist/index.d.ts", "import": "./src/index.ts" }` resolved to the
  declaration file and ended the chain.
- **Per-workspace aliases:** `enhancedResolveOptions.tsconfig` is enhanced-resolve 5.26's own
  option, `{ configFile, references: [workspace dirs] }`, which resolves each workspace's `paths`
  inside that workspace only. dependency-cruiser's `tsConfig` option takes one tsconfig, so two
  workspaces with `@/*` can't both resolve through it. dependency-cruiser's result schema doesn't
  know the option, so its `format()` rejects the result: `formatViolations` replaces it.
- **Type-only edges** are kept (`tsPreCompilationDeps: true`), matching ESLint's `deny`, and
  excluded from cycles with `viaOnly: { dependencyTypesNot: ["type-only"] }`.
- **`not-to-unresolvable:<workspace>`** fails every unresolved import except a package the
  workspace declares, directly or through `@types/*` (`typedPackages`, now in `architecture.ts`).
  The first version only failed `.`, `/`, `#`, `~/` and `@/` prefixes and left bare names to
  ESLint. Review found that unsound: an alias such as `@lib/types/runtime`, inherited from a base
  tsconfig with no `baseUrl`, resolved for ESLint into an allowed workspace but not for
  dependency-cruiser, so a reach through it passed both halves. The exemption is a `pathNot` of
  literal names, because dependency-cruiser refuses any regex with nested repetition ("unsafe
  regular expression").
- **`ownDirs` code** is followed like any reached module, so a `deny` reach through it was already
  reported before #245, and a test's import of an `allowRootFiles` file already resolved; the
  fixture pins both. New in #245: `not-to-unresolvable` includes `ownDirs` in its `from`, and three
  rules check what `ownDirs` code imports. `own-dirs-boundary:<ws>` is an allow-list: a resolved
  target that isn't core or a package import must sit in the workspace's own `src` or `ownDirs`, or
  an allowed workspace's `src`. Packages are exempt by dependency type (`PACKAGE_DEPENDENCY_TYPES`),
  never by a `node_modules` path: a second review found that a path exemption let
  `../../../node_modules/x` past the declared-package check. An installed copy of a workspace
  (pnpm's injected dependencies) is type `npm` at a `node_modules` path, so
  `own-dirs-workspace-package:<ws>` refuses it by the name of every other workspace, allowed or
  not (#249): ESLint refuses such a copy from `src` too, since a workspace's name is never a declared
  external, and a copy of an allowed workspace otherwise let `ownDirs` code reach its test files.
  The name match is why `defineArchitecture` refuses a dependency that installs a workspace under
  another name (`aliasedWorkspaceProblems`, #250): an injected alias passed both halves as a declared
  external. It reads bare, absolute and `file://` paths too, and compares folders by real path
  (`realRelative`), because review found pnpm installs `"alias": "../b"`, `file:<abs>` and, on a
  case-insensitive disk, `file:../B` as the workspace. A symlinked alias is refused as well, so the
  policy doesn't depend on how pnpm installs it. The first version listed forbidden workspace folders instead, and
  review broke it twice: a second hop through a folder beside them (`data/x.ts → ../other/y.ts →
  anything`), and a disallowed workspace nested inside an allowed one. Permit named folders, never
  a whole workspace folder. `own-dirs-test-file:<ws>` refuses `*.test.*` files inside the permitted
  `src` folders, which a path prefix can't. `own-dirs-undeclared:<ws>` is `dependencyTypes`
  `npm-no-pkg`; dependency-cruiser checks a file against its nearest `package.json`, which is why
  an `ownDirs` folder holding one is refused at load.
- **Guards in `runDepcruise`:** every rule's `from` must match a cruised module
  (`rulesMatchingNothing`; the `own-dirs-*` rules are exempt, since an `ownDirs` folder nothing
  imports has no code to check), something must be cruised, and the TypeScript transpiler must load
  (`transpilerProblem`). The call site of the transpiler check can't be mutation-tested in this
  repo, which always has TypeScript; the pure function is unit-tested.

`test/depcruise.spec.ts` runs the fixture through the built package in child processes, from the
root and from workspaces, and checks `EXPECTED_DEPCRUISE` in `test/architecture-expected.ts`. The
fixture's two `reaches-denied.ts` files (`src` and `test`, through `@fx/types/runtime`) are the
cases only dependency-cruiser sees, and `packages/shared` holds a runtime cycle that must be
reported and a type-only one that must not. The packed spec runs it in the installed consumer too.
The CLI returns 2, never 1, for anything that stops the check: a missing file, a directory, a
module that fails to load (a throwing `defineArchitecture` included), or a bad export.

### Cross-package `validate:*` commands (removed in 4.0)

A `commands["validate:X"]` entry whose `cwd:` escapes the package root (parent traversal or an absolute path outside it) fails with exit code 1 when it runs, either as a chain step or when invoked directly. It warned from 2.8.0 to 3.x. The check lives in `escapingValidateCwdError` (`src/cli/config.ts`) and is called from `runChain` and the CLI's direct-command dispatch, not from `loadConfig`, so unrelated commands such as `build` still work with a stale entry. Use a workspace orchestrator (Turbo, nx, `pnpm -r`) for cross-package validation instead. See issue #72.

## Key Files

- `src/index.ts` - Main library entry point
- `src/cli.ts` - CLI script for project initialization (TypeScript)
- `test/*.spec.ts` - Test files using Vitest
- `tsdown.config.ts` - Build configuration
- `vitest.config.ts` - Test configuration with coverage settings
- `src/oxlint-presets.ts` - The lint rules; `eslint.config.{base,fp,functype}.js` are the ESLint twins
- `STANDARDIZATION_GUIDE.md` - Instructions for applying this pattern to other projects
