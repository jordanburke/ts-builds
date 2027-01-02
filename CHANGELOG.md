# Changelog

All notable changes to this project are documented here. Format loosely follows
[Keep a Changelog](https://keepachangelog.com/); sections are generated from
conventional commits via `ts-builds changelog`.

## 5.4.0 (2027-01-01)

### Added

- **`ts-builds typecheck` sends telemetry too, if you've turned telemetry on.** It sends how often each TypeScript error
  code fired, and how often code reached for a member a functype type doesn't have. It never sends message text, member
  names, paths or code. Type-check runs carry `schema: 2`, so a receiver needs an update to store them, and can reject
  them until then. With telemetry on, `tsc`'s output prints when it finishes.

## 5.3.1 (2026-12-26)

### Fixed

- **`format` and `format:check` no longer skip `src/lib`,** with oxfmt or Prettier. The bundled ignore file lists `lib`
  because dev builds go there, and that matched source folders too. `format:check` can now fail on files it never
  looked at: run `ts-builds format` once. Other folders named `lib`, such as `scripts/lib`, are still skipped.

## 5.3.0 (2026-12-26)

### Changed

- **Oxlint and oxfmt are the default, and come with ts-builds.** There is nothing extra to install. Without an
  `oxlint.config.ts`, `lint` stops and says what to do; so does `format` when the project has a Prettier style of its
  own. To move: `export { default } from "ts-builds/oxlint-functype"` in `oxlint.config.ts`.
- **ESLint and Prettier are optional.** ts-builds no longer installs them. To stay, set
  `"lint": { "tool": "eslint" }, "format": { "tool": "prettier" }` in `ts-builds.config.json` and run:

  ```bash
  pnpm add -D eslint @eslint/js typescript-eslint typescript@^6.0.3 eslint-config-prettier \
    eslint-plugin-prettier eslint-plugin-simple-import-sort globals prettier
  ```

  With `ts-builds/eslint-boundaries`, add `eslint-plugin-boundaries@7.4.5 eslint-import-resolver-typescript@4.4.6`.
  With npm, run that as a second install: in one command npm refuses the resolver beside ESLint 10.
  `eslint-config-functype` isn't needed: its rules are inside ts-builds.
  `lint.useProjectEslint: true` still means ESLint, with no other switch.

- **An ESLint config beside an Oxlint one stops `lint`,** so Oxlint can't quietly replace the ESLint rules. Delete the
  one you don't use, or set `"lint": { "tool": "oxlint" }` or `"eslint"`. `format` does the same for a Prettier style of
  your own beside an oxfmt config.
- **Files with CRLF line endings fail `format:check`, and `format` writes LF.** Prettier kept either, and oxfmt has no
  such setting. For Windows checkouts, put `* text=auto eol=lf` in `.gitattributes`. oxfmt also follows `end_of_line` in
  an `.editorconfig`.
- **With npm, `node_modules/.bin/tsc` is now TypeScript 7.1,** which ts-builds brings for the linter. npm links it even
  over a version your project pins. `ts-builds typecheck` still runs your project's `typescript`. In your own scripts,
  call `node node_modules/typescript/bin/tsc`. pnpm isn't affected.
- **npm can refuse a fresh install beside `eslint-plugin-functype` 1** in a project that doesn't list `eslint` itself. Add
  `eslint@9` to the project.
- **`createBoundaries` throws with any `eslint-plugin-boundaries` but 7.4.5,** the version it is tested with, now that your
  project installs it.
- **`ts-builds typecheck` in a workspace package uses the workspace root's `typescript`** when the package has none, where
  it used the one ts-builds brings.
- **`lint.useProjectEslint` stops when ESLint isn't installed,** where `npx` would download the latest one.
- **`init` writes `oxlint.config.ts`,** and hoists `*oxlint*` and `oxfmt` instead of `*eslint*`, `*prettier*` and
  `globals`. `info` and `cleanup` no longer list ESLint and Prettier as bundled.
- **The install is larger:** about 190 MB instead of 145 MB in an empty project, in fewer packages. A project that
  already added Oxlint and oxfmt gets a smaller one. With pnpm, run `pnpm remove ts-builds` before you add this
  version, or the lockfile keeps ESLint and Prettier.

## 5.2.0 (2026-12-26)

### Added

- **Lint telemetry works with Oxlint.** With `"lint": { "tool": "oxlint" }`, `TS_BUILDS_TELEMETRY=1` now sends each run,
  where it silently sent nothing before. typescript-eslint and functype rules keep their ESLint names, so counts carry
  on after a switch. `silenced` is always 0, because Oxlint doesn't report what a disable comment hid. See "Lint
  telemetry" in the README.

## 5.1.1 (2026-12-25)

### Changed

- **The Oxlint presets no longer turn on `typescript/prefer-optional-chain`.** Oxlint's version is
  experimental, and reports conditions that `?.` would change. To keep it, set
  `"typescript/prefer-optional-chain": "error"` in your `oxlint.config.ts`. The ESLint presets still have it.
  Remove disable comments for this rule: they now warn as unused, and `lint.maxWarnings: 0` fails on that.

### Fixed

- **`format` with oxfmt reads `package.json` before other Prettier configs, as Prettier does.** It missed
  a custom `prettier` key in `package.json` behind a `.prettierrc` that names `ts-builds/prettier`, and
  formatted over that style instead of stopping.
- **`format` ignores a falsy `prettier` key, such as `"prettier": false`, as Prettier does.** A project with no
  other Prettier config now gets ts-builds' style, not Prettier's defaults.

## 5.1.0 (2026-12-25)

### Added

- **Oxlint and oxfmt, opt-in.** Set `"lint": { "tool": "oxlint" }` or `"format": { "tool": "oxfmt" }`, or both,
  and install the tool yourself. `ts-builds/oxlint-functype`, `/oxlint-fp` and `/oxlint` turn on the same
  rules as their ESLint twins, and `ts-builds/oxfmt` is the Prettier style. ESLint and Prettier stay the
  default. See "Oxlint and oxfmt" in the README.
- **`ts-builds init` writes `eslint.config.mjs`** with `ts-builds/eslint-functype` when the project has
  no ESLint config. An existing config is never edited. If it uses `ts-builds/eslint` while `functype`
  is a dependency, `init` says so. To opt out of functype, import `ts-builds/eslint` instead.
- **`ts-builds doctor` checks the functype lint setup** when `functype` is in `dependencies` or
  `peerDependencies`. `ts-builds/eslint` has no functype rules and reports nothing about it, so a
  functype project on that preset looked clean.

### Changed

- **`ts-builds doctor` exits 1** in two new cases. If the ESLint config imports only `ts-builds/eslint`,
  import `ts-builds/eslint-functype`. If the installed lint rules target another functype major, use
  ts-builds 5 for functype 2 and `^4.8.1` for functype 1.
- **`ts-builds config` writes `"lint": { "maxWarnings": 0 }`.** Remove it to let warnings pass.
- The docs lead with `ts-builds/eslint-functype`. The presets themselves are unchanged.

## 5.0.0 (2026-11-22)

### ⚠ Breaking changes

#### functype 2.0 only

ts-builds now depends on the functype 2.0 family: `functype` and `functype-os` `^2.0.0`, and
`eslint-config-functype` and `eslint-plugin-functype` `^2.200.0`. 4.8.x stays on 1.x, capped below
2.200. The family moves together, because functype-os 2.0 needs functype `>=2.0.0`. To move a
codebase from functype 1.x, follow [Upgrading to functype 2.0](https://functype.org/upgrading-to-2).

`ts-builds/eslint-functype` is the only preset that changes. The base and fp presets don't:

- **Every functype rule the preset turns on is an error.** eslint-plugin-functype 2.200's
  `recommended` preset has no warnings. These are new errors, or were warnings before:
  `prefer-list` and `no-array-mutation` (mutable array types and in-place changes), `prefer-option`,
  `prefer-either` and `prefer-try`, `no-get-unsafe`, `no-floating-io`, `no-floating-result` and
  `no-serialize-container`, and the React rules `no-getOrThrow-in-render` and
  `must-fold-on-component-return`. `prefer-fold` also reports a guard followed by an unwrap.
  `prefer-flatmap` and `prefer-do-notation` are off. On ts-builds' own `src/` it reported over 100
  errors, nearly all `prefer-list`. The preset's two TypeScript warnings,
  `no-unnecessary-condition` and `strict-boolean-expressions`, stay warnings.
- **`@typescript-eslint/unbound-method` is an error.** On functype 2.0 a method used without its
  value, as in `xs.map(opt.getOrElse)` or `const { map } = opt`, throws. It was a warning in 4.8.
- **Test files** also turn off `no-floating-result` and `no-serialize-container`, from the plugin's
  `tests` config, alongside `prefer-option`, `prefer-either`, `prefer-try` and `unbound-method`.

#### Arrays in the published types are `ReadonlyArray`

The types `ts-builds/architecture`, `ts-builds/eslint-boundaries` and `ts-builds/depcruise` export now
use `ReadonlyArray` for arrays the caller only reads. The values are unchanged at runtime.

- `ts-builds/eslint-boundaries`: `BoundariesConfig.configs`, `denySources()`'s return, and
  `DirectiveSource`'s arrays.
- `ts-builds/depcruise`: `DepcruiseConfig.forbidden` and `.entries`, `DepcruiseReport.violations`,
  `DepcruiseViolation.via`, and `rulesMatchingNothing()`'s return.
- `ts-builds/architecture`: `coreModulesMatching()` and `typedPackages()`'s returns.

Code that assigns one to a mutable array type, mutates it, or passes it where a mutable array is
expected no longer compiles. Copy it: `[...createBoundaries(architecture).configs]`, or
`Array.from(config.entries)` for dependency-cruiser's `cruise()`. `defineConfig(...configs)` and the
README's `[...baseConfig, ...createBoundaries(architecture).configs]` compile unchanged;
`defineConfig(configs)` without the spread doesn't.

**Upgrade:** run `ts-builds lint` and fix what it reports. eslint-plugin-functype offers a
`ReadonlyArray<…>` suggestion for most `prefer-list` findings, which an editor can apply. To keep a
rule off, set it to `"off"` in a block after the preset.

ts-builds' own CLI code moved too: `orElse(value)` became `getOrElse(() => value)` and `or(x)` became
`orElse(() => x)`, its arrays are `ReadonlyArray` (see above for the published ones), and its
dropped results are handled.
`ts-builds changelog --output` and `ts-builds size --save` now exit 1 when they can't write their
file, where they used to report success.

## 4.8.1 (2026-11-22)

### Bug Fixes

- **lint (`ts-builds/eslint-functype`):** `eslint-config-functype` and `eslint-plugin-functype` are
  capped at `>=2.127.0 <2.200.0`. ts-builds 4.8.0 asked for `^2.127.0`, which admits
  eslint-plugin-functype 2.200.0, the functype 2.0 release. That version's `recommended` preset turns
  every rule it enables to `error`, including `prefer-list` and `no-array-mutation`, so a fresh
  install of 4.8.0 can fail `lint` on code that passed the day before. On ts-builds' own `src/` it
  reports 116 errors. The functype 2.0 family will come in a ts-builds major.

### Dependencies

- `typescript-eslint` `^8.73.0`, and `vitest` and the `@vitest/*` packages `^5.1.1`. `functype` and
  `functype-os` stay `^1.27.0`, which now resolves 1.27.2, the last 1.x release. The floors stay at
  versions over a day old, so a consumer under pnpm's `minimumReleaseAge` can install this release
  the day it ships.
- The exact pins move: `eslint-plugin-boundaries` 7.4.3 → 7.4.4 (its dependencies `@boundaries/elements`,
  `@boundaries/config` and `@boundaries/policies` move a patch each, with no change to their code), and `dependency-cruiser` 18.7.2 → 18.8.0. 18.9.0 was under
  a day old, inside pnpm's one-day `minimumReleaseAge`.
- TypeScript stays on 6.0: `typescript-eslint` 8.73.0, its newest release, still supports only
  `typescript <6.1.0`.
- The `minimatch` override for GHSA-g3hv-75wg-m249 is gone. `@typescript-eslint/typescript-estree`
  8.73.0 now asks for minimatch `^11.0.1`, so nothing in the graph asks for an affected version.
  This only changed ts-builds' own install: overrides never reached consumers.

## 4.8.0 (2026-11-22)

### Features

- **eslint:** the functype preset (`ts-builds/eslint-functype`) warns on
  `@typescript-eslint/unbound-method`, with `ignoreStatic: true`. functype 2.0 moves value methods
  onto shared prototypes, so a detached call such as `xs.map(opt.orElse)` or `const { map } = opt`
  will throw, and the warning finds those calls first. On functype 1.x it only sees members declared
  with method syntax: it finds Option's, but misses most of Try's, Either's and List's, which are
  arrow-typed properties, such as `tr.map` and `const { map } = tr`. It is off for test files. A
  repo that lints with `lint.maxWarnings: 0` or `--max-warnings=0` fails `lint` if it has such
  calls, until it fixes them or turns the rule off. The base and fp presets don't change.

## 4.7.0 (2026-11-15)

### Features

- **lint:** `lint.maxWarnings` in `ts-builds.config.json` (#252) fails `lint` when it finds more warnings than
  that, as ESLint's `--max-warnings` does, with ESLint's message plus the count and exit code 1. `0`
  makes every warning fail, and warnings fixed in fix mode don't count. The sidecar is still written,
  and with `lint.useProjectEslint` the limit is passed to your ESLint as `--max-warnings`. A value
  that isn't a whole number of 0 or more stops `lint` with exit code 2 and, on the bundled path, a
  `fatal` sidecar. `lint:summary` still gates on errors and fatal reports only, not on the limit.

### Bug Fixes

- **architecture:** `defineArchitecture` refuses a dependency that installs a workspace under another
  name (#250): `"alias": "workspace:@scope/b@*"`, `npm:@scope/b@…`, or a path to its folder (`../b`,
  `workspace:`, `file:` and `link:` paths, absolute paths and `file://` URLs, compared by real
  path). Under injected dependencies an import of the alias passed ESLint and depcruise as a
  declared external package. A symlinked alias, which both halves resolved, is refused too, so the
  policy doesn't depend on how pnpm installs it.
- **depcruise:** `own-dirs-workspace-package` refuses an installed copy of any other workspace, not
  only one outside `allow` (#249). A copy of an allowed workspace let `ownDirs` code import its test
  files, and ESLint already refuses such a copy from `src`. The README lists injected workspace
  dependencies as unsupported.
- **architecture:** the nested-workspace refusal is tested for a workspace inside another's `test`
  as well as its `src` (#248).

## 4.6.0 (2026-11-15)

### Features

- **architecture (preview):** two named escapes for legitimate imports the boundary policy had no
  way to allow (#245). Disable comments stay banned.
  - **`ownDirs`**, per workspace, lists folders beside `src` and `test` that its own code may
    import, such as `drizzle`. Another workspace importing them still fails, even one whose `allow`
    names this workspace. ESLint doesn't lint those folders, so `ts-builds depcruise` checks what
    the reached `ownDirs` code imports. A local import must land in the workspace's own `src` or
    `ownDirs`, or an allowed workspace's `src`, and not on a test file there
    (`own-dirs-boundary:<workspace>`, `own-dirs-test-file:<workspace>`). A package must be declared
    (`own-dirs-undeclared:<workspace>`) and not an installed copy of a workspace outside `allow`
    (`own-dirs-workspace-package:<workspace>`), and every import must resolve. `defineArchitecture`
    also refuses a workspace folder inside another workspace's `src` or `test`.
  - **`testPolicy.allowRootFiles`** lists repo files outside every workspace that test files may
    import, such as `eslint.config.mjs`. Source files still may not. Paths or globs (`*`, `**`,
    `?`), expanded once by `defineArchitecture`.
  - `defineArchitecture` throws for an `ownDirs` entry that isn't an existing plain folder inside
    the workspace and outside `src` and `test`, or that holds a `package.json`, and for an
    `allowRootFiles` entry that matches no file or a file inside a workspace. Both refuse a symlink,
    a name in a different case from the one on disk, and a name with any of `* ? [ ] { } ( ) ! \`,
    which the boundary plugin's matcher would read as a pattern.
  - A disallowed import of a local file outside every workspace now names the file and the option
    that would allow it (`ownDirs`, or `testPolicy.allowRootFiles` from a test). An unresolved
    local path says so.
  - The README notes that a boundary config which doesn't spread `ts-builds/eslint` needs a
    TypeScript parser of its own.

- **architecture (preview):** `ts-builds depcruise` checks the same architecture policy across the
  whole import graph with dependency-cruiser (#239, second part). It reports a workspace reaching a
  package its `deny` lists through other workspace modules, which the per-file ESLint rules can't
  see, and runtime import cycles. It fails, rather than passes, on an import that doesn't resolve and
  isn't a package the workspace declares, on a rule that matches no file, and when
  dependency-cruiser can't load TypeScript. It works from the root or any workspace, and resolves
  each workspace's `paths` aliases from its own `tsconfig.json`. `createDepcruise` and
  `runDepcruise` from the new `ts-builds/depcruise` export expose the config and the run. New
  dependency, pinned exactly: `dependency-cruiser` 18.7.2, about 23 more installed packages.

- **architecture (preview):** architecture boundaries for pnpm monorepos (#239, first part). One
  policy module in your repo, `defineArchitecture` from the new `ts-builds/architecture` export,
  says which workspaces may import which. `createBoundaries` from `ts-builds/eslint-boundaries`
  turns it into an eslint-plugin-boundaries config. The config forces each plugin default that
  passes silently: an absolute root path, elements at each workspace's `src` and `test`, the
  TypeScript resolver, disallow by default for every origin, and an error for an unknown file, an
  unknown local import, or a comment that would silence a `boundaries/*` rule. A workspace may
  import only the externals its own `package.json` declares, type-only imports may also come from
  its `devDependencies` and `@types` packages, and source files may not import test files. A
  policy's `deny` wins over a declared dependency, and a core-module entry covers both spellings
  (`fs` and `node:fs`). The rules only take effect when you import the new exports.
- **dependencies:** three new runtime dependencies, which every consumer installs:
  `eslint-plugin-boundaries` 7.4.3 and `eslint-import-resolver-typescript` 4.4.5, both pinned
  exactly, and `unrs-resolver` `^1.13.0`. Nothing imports the last one; it keeps the resolver off
  `unrs-resolver` 1.12.x, whose `postinstall` script fails pnpm's strict build check
  (`ERR_PNPM_IGNORED_BUILDS`) on every pnpm version. Install size grows by about 35 packages,
  including a native resolver binding.

### Dependencies

- raise bundled dependency ranges to their newest installable releases (#240, #247): `functype` /
  `functype-os` `^1.27.0`, `eslint-plugin-functype` / `eslint-config-functype` `^2.127.0`,
  `typescript-eslint` `^8.72.2`, `prettier` `^3.10.1`, `eslint` `^10.15.0`, `eslint-plugin-prettier`
  `^5.5.7`, `globals` `^17.14.0`, and `vitest` and the `@vitest/*` packages `^5.1.0`. A consumer's
  install now resolves at least these versions. Two are held:
  - TypeScript stays on 6.0, because `typescript-eslint` 8.72.2, its newest release, supports only
    `typescript <6.1.0`.
  - `eslint-plugin-boundaries` stays pinned at 7.4.3. 7.4.4 was under a day old at release, inside
    pnpm's one-day `minimumReleaseAge`.

  The functype ESLint packages' 2.127.0 changes no rule or config, so lint results don't move.

- **lint (`ts-builds/eslint-functype`):** `eslint-plugin-functype` 2.126.0 changes how
  `functype/prefer-option` reports, still as a warning. A three-state type such as `a?: T | null`
  now reports under a new message id, `preferWireForThreeStates`, with no suggestions. A nested
  union such as `(string | null) | undefined` reports once instead of twice, so warning counts can
  drop. Lint telemetry, which splits counts by message id, shows the new id.

## 4.5.0 (2026-11-12)

### Features

- **telemetry:** each run's payload adds `messages`, every rule's counts split by the message id it
  reported, such as `preferOption`. A message id is a fixed name in the rule's code, not the message
  text. It shows which of a rule's messages fires or gets silenced. Left out when no finding had one.
- **telemetry:** opt-in trace to file and line (#235). With `TS_BUILDS_TELEMETRY_TRACE=1` as well, the
  payload adds `trace`: the repo from the git remote as `host/owner/repo`, the commit (`HEAD`), and
  each finding's rule, message id, kind, file and line. It never sends code. A finding in an untracked
  file, or in one that differs from `HEAD`, is left out and counted in `dropped`, so every line
  matches the commit; if git can't tell, every finding is left out. The trace keeps at most 200
  findings and keeps the payload under 60 KB. A local or relative-path remote isn't traced. Turn it on
  only for repos whose names and file paths you're happy to send.

## 4.4.1 (2026-11-12)

### Bug Fixes

- **format:** `format` and `format:check` in a workspace package now also read the workspace root's
  `.prettierignore` (the nearest ancestor with `pnpm-workspace.yaml`, or a `package.json` with `workspaces`).
  prettier reads `.prettierignore` only from the directory it runs in, so a rule a monorepo states once at its
  root, such as a generated file, applied when formatting from the root and not when each package formatted
  itself: per-package `format` rewrote the file, and `ts-builds ci`'s `format:check` failed on it.
  **Behaviour change:** a package run now applies the root's patterns, and a package's own `.prettierignore`
  can't re-include what the root excludes. A monorepo whose root `.prettierignore` lists `apps/` or
  `packages/` (so the root run skips packages that format themselves) now checks nothing when each package
  runs `format`. Take those entries out of the root `.prettierignore`.

## 4.4.0 (2026-11-11)

### Features

- **cli:** `ts-builds ci` runs the package's `validate` chain with each step that writes swapped for its
  check (`format` → `format:check`, `lint` → `lint:check`), for CI, where nothing should rewrite the tree. It
  is derived from `validate`, so the two can't drift, and a `chains.ci` in `ts-builds.config.json` replaces
  it, as does an existing `commands.ci`. A config that replaces `format` or `lint` without replacing its check
  makes `ci` fail and name the fix, rather than check with ts-builds' own tool. Run it as `pnpm run ci`:
  `pnpm ci` and `npm ci` are clean installs. ts-builds' own CI now runs it.

## 4.3.0 (2026-11-08)

### Bug Fixes

- **cli:** a `commands` entry or chain named after a built-in step (`lint`, `lint:check`, `build`, `typecheck`,
  `test`, …) now replaces it when you run that command directly, not only inside `validate` and other chains. Before,
  `ts-builds lint:check` ran the built-in lint even when the config replaced it, so a repo that overrode lint
  to add `--max-warnings=0` or lint its tests got a weaker check from `pnpm lint:check` than from
  `pnpm validate`. A repo whose `package.json` script runs `ts-builds <step>` and whose config overrides that
  step now runs the override from the script as well.
- **lint:** an override of `lint` or `lint:check`, run directly or in a chain, removes any old
  `.ts-builds/lint-report.json`. ts-builds' lint doesn't run then, so `lint:summary` would have read stale counts.
- **process:** `runCommand` no longer triggers Node 24's DEP0190 deprecation warning ("Passing args to a child
  process with shell option true"), which every format, lint, test and build run printed. It builds the same
  command line Node did, so behaviour is unchanged.

### Dependencies

- ts-builds' own install overrides `minimatch` to `^11.0.1` for GHSA-g3hv-75wg-m249. pnpm overrides don't reach
  consumers, so a repo that wants the same fix needs its own override.

## 4.2.0 (2026-11-08)

### Features

- **lint:** opt-in telemetry. With `TS_BUILDS_TELEMETRY=1` and `TS_BUILDS_TELEMETRY_URL` set, `ts-builds lint` sends each
  run's per-rule counts to that URL: errors, warnings, and findings silenced by an `eslint-disable` comment. It
  also sends the plugin rules that are on and the toolchain and plugin versions. It sends no file paths, source or
  messages. It's off by default, `DO_NOT_TRACK=1` always turns it off, and env vars are
  the only way to turn it on. `TS_BUILDS_TELEMETRY_DEBUG=1` prints the payload instead of sending it. A send waits at
  most 2 seconds and never changes the exit code. It doesn't cover `lint.useProjectEslint`.
- **lint:** `.ts-builds/lint-report.json` has a `rules` field with the same per-rule counts.

### Dependencies

- `eslint-config-functype` and `eslint-plugin-functype` now need `^2.124.1`. That version stops
  installing `@eslint/eslintrc`, and with it `minimatch` 3.x.

## 4.1.0 (2026-11-04)

### Features

- **lint:** the fp and functype configs relax the rules that misread a test's shape, for test files
  only (#213). They spread functype's `test-overrides` and, in the functype config, the plugin's
  `tests` config, so `eslint-config-functype` and `eslint-plugin-functype` now need `^2.124.0`.
  Formatting, import sorting and the rest stay on. The base config is unchanged.
- **lint:** `lint.includeTests` lints `testDir` as well as `srcDir` (#213), on both the bundled and
  `useProjectEslint` paths. A missing `testDir` is skipped, and `lint:summary` and the sidecar count
  both directories. It's off by default in 4.x, because turning it on can fail `validate` in a repo
  whose tests were never linted; 5.0 turns it on. On the bundled path, test files that no tsconfig
  includes count as errors and print as one message naming the fix, not one parse error per file.
  The `package-scripts.json` templates use `ts-builds lint` in place of a hard-coded `eslint ./src`.
- **doctor:** warns about a stray `pnpm-workspace.yaml` inside a workspace package (#210), such as
  one an older `doctor --fix` wrote into `packages/a`. pnpm ignores its settings from the root, but
  pnpm run from that package treats it as a separate workspace: it ignores the root's settings and
  `packageManager` pin and writes its own `pnpm-lock.yaml`. The warning names the root and suggests
  moving the settings there and deleting the file, or adding `!packages/a` to the root's `packages`
  to keep it separate. `doctor` reports it from the package itself, and from the root for every
  listed package. A nested `pnpm-workspace.yaml` in a directory the root doesn't list is left
  alone. `--fix` never deletes the file, and from a stray package it refuses to write.

### Bug Fixes

- **doctor:** `doctor --fix` run from a workspace package no longer writes anything (#208). It used
  to migrate the package's `.npmrc` hoist patterns, its `package.json` `pnpm` field and
  `allowBuilds` into the package's own `pnpm-workspace.yaml`. pnpm doesn't apply settings from a
  package's own `pnpm-workspace.yaml` to the workspace, and the stray file can make pnpm treat the
  package as its own workspace root. When `--fix` would write anything there, it now changes nothing
  and names the workspace root to run it from. Settings in a package's own `.npmrc` or
  `pnpm` field must be moved to the root by hand, because moving them automatically could switch
  on settings that are inert today. 4.0.2 already did this for `minimumReleaseAgeExclude`.

## 4.0.2 (2026-10-24)

### Bug Fixes

- **doctor:** the `minimumReleaseAge` check runs again on pnpm 12 (#206). It ran
  `pnpm install --resolution-only`, which pnpm 12 rejects, and `doctor` ignored the failure and
  reported "pnpm 11 ready" without checking. It now runs `pnpm install --lockfile-only`, which pnpm
  11 and 12 both support. Older gaps fixed with it:
  - On recent pnpm 11 too (verified on 11.27.0), the default lenient mode prints the too-new
    packages in a form the parser did not read, so nothing was flagged. `doctor` now reads both of
    pnpm's output forms. pnpm 12 wraps its errors at 80 columns and splits dates and package names
    at hyphens, so `doctor` rejoins those lines before reading them.
  - pnpm 12 run from a monorepo package adds the entries to the root `pnpm-workspace.yaml` without
    printing them, so `doctor` also reads what pnpm wrote there. pnpm writes scoped entries
    single-quoted (`- '@scope/name@1.0.0'`), and `doctor` now reads those quotes, both here and when
    `--fix` checks which entries already exist.
  - In lenient mode pnpm writes the too-new packages into `pnpm-workspace.yaml` during the probe,
    and `doctor` left that edit behind. The probe now restores `pnpm-workspace.yaml` as well as
    `pnpm-lock.yaml`, including at a monorepo's workspace root.
- **doctor:** when pnpm fails without reporting a too-new package, `doctor` now warns that the
  check could not run, instead of reporting ready. `doctor --fix` reports the step as skipped.
- **doctor:** `doctor --fix` run from a monorepo package no longer writes `minimumReleaseAgeExclude`
  into the package's own `pnpm-workspace.yaml`, which pnpm never reads. It names the workspace root
  to run `--fix` from instead.
- **doctor:** one limit to know about. `--lockfile-only` doesn't re-resolve versions the lockfile
  already pins. pnpm checks those through its lockfile verification instead, and `doctor` reads
  that error. But pnpm caches a passing verification on each machine and reuses it for the same
  lockfile. A lenient install on the same machine records a pass, so `doctor` then reports ready
  for a lockfile that pins too-new versions, while a CI runner with a cold cache fails the install.
  Verified on pnpm 11.27.0 and 12.15.0. The old `--resolution-only` probe re-resolved everything,
  but pnpm 12 has no equivalent flag.

## 4.0.1 (2026-10-23)

### Dependencies

- update bundled dependencies within their existing ranges, no majors (#203): `typescript-eslint` 8.72.0,
  `eslint-plugin-functype` / `eslint-config-functype` 2.119.0, `functype` / `functype-os` 1.19.0, plus
  Dependabot patch and minor bumps since 4.0.0. TypeScript stays on 6.0, because `typescript-eslint`
  does not support TypeScript 7 yet.

### CI/CD

- drop the unpermitted Dependabot Approve step and pin `.nvmrc` to 24.21.0 (#195)
- drop a trailing blank line that prettier rewrote on every validate (#204)

## 4.0.0 (2026-10-03)

### ⚠ Breaking changes

#### Bundled vitest moves to 5

ts-builds ships `vitest`, `@vitest/ui` and `@vitest/coverage-v8` as dependencies, so this
release moves every consumer to vitest 5 (`^5.0.3`).

- **Node 22.12+ is required.** `engines.node` is now `^22.12.0 || ^24.0.0 || >=26.0.0`,
  matching vitest 5. Vite 6.4+ is required, which the `vite` peer range (`^7 || ^8`) already covers.
- **Keep all three vitest packages on the same version.** `@vitest/ui` and `@vitest/coverage-v8`
  peer on vitest at an exact patch. If you pin `vitest` yourself at 4 while on ts-builds 4.0,
  hoisting can leave you with vitest 5 types and a vitest 4 runner. Remove your own pin, or
  move it to 5.
- The shipped `ts-builds/vitest` base config needs no changes. Its `globals`, `environment`,
  `include` and coverage settings behave the same under vitest 5.

Vitest 5 changes that can break existing tests (see the
[vitest 5 migration guide](https://main.vitest.dev/guide/migration)):

- `clearMocks` is on by default. Mock call history resets before every test. Set
  `clearMocks: false` to keep the old behavior.
- `vi.mock`, `vi.unmock` and `vi.hoisted` must be called at the top level of a file.
  `vi.doMock` is unaffected.
- `toThrow("")` now matches any error message. Use `toThrow(/^$/)` to match an empty one.
- `bench` is a test fixture, not a top-level import:
  `test("sort", async ({ bench }) => { await bench("sort", fn).run() })`. Files keep their
  `.bench.ts` names, and `vitest run` skips them.
- The JSON and JUnit reporters write into a `.vitest/` directory instead of stdout. Add
  `.vitest/` to `.gitignore`.
- Config files are no longer looked up from parent directories. A monorepo package that relied
  on a `vitest.config.ts` at the workspace root must pass `--config` or get its own config.

#### `validate:*` commands can no longer leave the package (#72)

A `commands["validate:X"]` entry whose `cwd` escapes the package root now fails with exit
code 1 instead of running. It has printed a deprecation warning since 2.8.0. Commands without
the `validate:` prefix, and `validate:*` commands whose `cwd` stays inside the package, are
unaffected. Use Turbo, nx or `pnpm -r` for cross-package validation.

### Bug Fixes

- **chains**: a chain reached from two branches of another chain (for example
  `validate: ["a", "b"]` where both `a` and `b` include `shared`) now runs. It was reported
  as `Circular chain reference detected` and failed. Real cycles are still caught.

### Dependencies

- raise the floors to `functype ^1.11.0`, `eslint-plugin-functype ^2.111.0` and `eslint-config-functype ^2.111.0`

### Upgrade note: the functype ESLint preset is stricter

This affects you only if you lint with `ts-builds/eslint-functype` (`eslint.config.functype.js`).
That preset spreads `eslint-plugin-functype`'s `recommended` rules, so it carries whatever
plugin version resolves. 2.111.0 already fell inside the old `^2.109.0` range, so a fresh
install or lockfile update may have pulled it in before this release.

Five rules moved from `warn` to `error` in `recommended`:

- `functype/no-imperative-loops`
- `functype/prefer-map`
- `functype/prefer-fold`
- `functype/prefer-functype-map`
- `functype/prefer-functype-set`

`functype/no-let` already errored. `prefer-option`, `prefer-either` and `prefer-try` still warn.

Several defaults changed to cut false positives:

- `prefer-fold` checks predicate calls only. Set `checkNullable: true` to also report plain null checks.
- `prefer-map` no longer reports loops (`checkForLoops: false`), because `no-imperative-loops` covers them.
- `prefer-functype-map` / `prefer-functype-set` skip a native `Map`/`Set` the code mutates on purpose (`allowMutable: true`).
- `no-imperative-loops` skips `for await` loops and loops whose body `yield`s.
- `prefer-option` skips `T | null` inside `useState` / `useRef` type arguments (`allowUseState: true`).

The `@invariant` JSDoc tag from functype 1.10.0 is gone in 1.11.0, along with the
`allowInvariantMarker` rule option. A config that still sets `allowInvariantMarker` now fails
validation. Use `invariant(cond, msg)` from `functype` for bug checks instead, and
`@interop <reason>` or `orThrow(builder)` where a host needs a throw.

**How to fix:** replace push-only loops with `map` / `filter` / `flatMap`, index scans with
`findIndex` / `find`, accumulator loops with `reduce` or `fold`, and lookup `Set` / `Map`
literals with functype's `Set` / `Map`. See the
[eslint-plugin-functype README](https://www.npmjs.com/package/eslint-plugin-functype) for the
boundary tools (`Wire<T>`, `@interop`, `invariant()`).

**To downgrade a rule while you migrate**, add an override after the preset. In a tooling
folder that cannot import `functype` (for example `scripts/` in a package with no `functype`
dependency), downgrade only the two rules whose fix needs functype's `Map` / `Set`. Keep
`no-let`, `no-imperative-loops` and `prefer-map` on there, because their fixes use plain
`const` and native array methods:

```js
import functype from "ts-builds/eslint-functype"

export default [
  ...functype,
  {
    files: ["scripts/**"],
    rules: {
      "functype/prefer-functype-map": "off",
      "functype/prefer-functype-set": "off",
    },
  },
]
```

## 3.4.1 (2026-08-17)

### CI/CD

- bump actions off Node 20 runtimes, add Node 22.x to test matrix (#151) ([fc49b85](https://github.com/jordanburke/ts-builds/commit/fc49b85b4aa04f14b9d4262c79815f8ed4d21f62)) [#151](https://github.com/jordanburke/ts-builds/issues/151), [#150](https://github.com/jordanburke/ts-builds/issues/150)

> Verified against the published package: `npm install ts-builds@3.4.1` resolves with the bundled `eslint@10.8.1`, and `lint:summary` aggregates per-package sidecars correctly in a two-package monorepo — the CI-gating exit code fires on errors, goes green when clean, and fails closed on zero reports.

## 3.4.0 (2026-08-17)

### Features

- **lint**: aggregate lint results across a monorepo with `lint:summary` (#149) ([3c8ad17](https://github.com/jordanburke/ts-builds/commit/3c8ad17333c33704f7834597ee56d41cc7bd54a5)) [#149](https://github.com/jordanburke/ts-builds/issues/149)

  Each `ts-builds lint` / `lint:check` writes a machine-readable per-package sidecar
  `.ts-builds/lint-report.json`; the new `ts-builds lint:summary [dir]` aggregates
  those into one grand total with a CI-gating exit code (nonzero on any package with
  errors, a crash, an unreadable report, or zero reports found). The bundled lint path
  now runs ESLint via its Node API for exact counts; `useProjectEslint: true` keeps the
  spawn and emits no sidecar.
