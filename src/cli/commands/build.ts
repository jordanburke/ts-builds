import { existsSync } from "node:fs"
import { readdir, rm, stat } from "node:fs/promises"
import { dirname, join, relative, resolve, sep } from "node:path"
import { fileURLToPath } from "node:url"

import type { ESLint } from "eslint"
import { invariant, List, Map, Option, Set, Try } from "functype"
import { Fs } from "functype-os"

import {
  cwdEscapesPackageRoot,
  formatToolProblem,
  lintToolProblem,
  loadConfig,
  type ResolvedConfig,
  targetDir,
} from "../config"
import { ESLINT_INSTALL, nearestEslintConfig } from "../eslint-preset"
import {
  buildLintReport,
  fatalLintReport,
  type LintReport,
  packageJsonName,
  readPackageName,
  writeLintReport,
} from "../lint-report"
import {
  formatResults,
  installedOxcTool,
  nearestOxcConfig,
  notInstalled,
  oxlintEnv,
  packageJsonOf,
  printOxlintConfig,
  readOxlintOutput,
  runScript,
  toEslintResults,
  withEslintRuleNames,
} from "../oxc"
import { runCommand } from "../process"
import { reportLintTelemetry, TELEMETRY_TIMEOUT_MS } from "../telemetry"
import { countsTypeErrors, reportTypecheckTelemetry } from "../typecheck-telemetry"
import { captureTsc, declaresNativeTypeScript, runTsc } from "../typescript"

const TRANSIENT_RM_ERRORS = Set.of("EBUSY", "EPERM", "ENOTEMPTY", "EMFILE")
const RETRY_DELAYS_MS = [100, 250, 500, 1000]

/**
 * Recursively remove a directory with retries on transient filesystem errors.
 *
 * On Windows, antivirus scanners, file watchers, and IDE indexers can briefly
 * hold file handles in `dist/` right after a build, causing `fs.rm` to fail
 * with EBUSY/EPERM/ENOTEMPTY/EMFILE. `rimraf` papered over this with retries;
 * we keep the same robustness without the install-graph dependency.
 *
 * Returns 0 on success (including when the directory didn't exist),
 * 1 if every retry failed.
 */
export function cleanDir(absPath: string): Promise<number> {
  return removeWithRetry(absPath, 0)
}

async function removeWithRetry(absPath: string, attempt: number): Promise<number> {
  const removed = await Try.fromPromise(rm(absPath, { recursive: true, force: true }))
  return removed.fold(
    async (err) => {
      const code = (err as NodeJS.ErrnoException).code ?? ""
      const delay = RETRY_DELAYS_MS[attempt]
      if (!TRANSIENT_RM_ERRORS.has(code) || delay === undefined) {
        console.error(`Failed to clean ${absPath}: ${err.message}`)
        return 1
      }
      await new Promise((r) => setTimeout(r, delay))
      return removeWithRetry(absPath, attempt + 1)
    },
    () => Promise.resolve(0),
  )
}

async function cleanDist(): Promise<number> {
  return cleanDir(join(targetDir, "dist"))
}

/**
 * Absolute path to ts-builds' own bundled `.prettierignore` (lockfiles, dist, coverage, …), or
 * null if it can't be located. Resolved relative to this module — which tsdown bundles into
 * `dist/cli.js` — so `../.prettierignore` is the installed package root regardless of the
 * consumer's cwd. Exported so a unit test pins the resolution (a future build layout change that
 * broke it would otherwise silently degrade to bare formatting). The `existsSync` guard makes a
 * missing asset fall back to bare discovery rather than break `format` outright.
 */
export function bundledPrettierIgnorePath(): Option<string> {
  const p = fileURLToPath(new URL("../.prettierignore", import.meta.url))
  return Option(existsSync(p) ? p : undefined)
}

/**
 * Absolute path to ts-builds' own shareable `prettier-config.cjs` — the same file exported as
 * `ts-builds/prettier`. Resolved the same way as the bundled ignore, with the same existence guard
 * so a missing asset degrades to prettier's own defaults rather than breaking `format`.
 */
export function bundledPrettierConfigPath(): Option<string> {
  const p = fileURLToPath(new URL("../prettier-config.cjs", import.meta.url))
  return Fs.existsSync(p) ? Option(p) : Option.none<string>()
}

/**
 * Config filenames prettier discovers, in its own precedence order (prettier 3.10). A `prettier` key
 * in the same folder's package.json comes before all of them. Kept in sync
 * with https://prettier.io/docs/configuration — a name missing here makes us wrongly conclude the
 * consumer has no config and override it with `--config`.
 */
const PRETTIER_CONFIG_FILES = List([
  ".prettierrc",
  ".prettierrc.json",
  ".prettierrc.yml",
  ".prettierrc.yaml",
  ".prettierrc.json5",
  ".prettierrc.js",
  "prettier.config.js",
  ".prettierrc.ts",
  "prettier.config.ts",
  ".prettierrc.mjs",
  "prettier.config.mjs",
  ".prettierrc.mts",
  "prettier.config.mts",
  ".prettierrc.cjs",
  "prettier.config.cjs",
  ".prettierrc.cts",
  "prettier.config.cts",
  ".prettierrc.toml",
])

/** True when `dir` holds any file prettier would load as a config. */
function hasPrettierConfigFile(dir: string): boolean {
  return !PRETTIER_CONFIG_FILES.filter((f) => Fs.existsSync(join(dir, f))).isEmpty
}

/** True when `dir`'s package.json declares a `prettier` key (a path, a package name, or inline options). */
function packageJsonDeclaresPrettier(dir: string): boolean {
  return (
    Fs.readFileSync(join(dir, "package.json"))
      .toOption()
      // An unparseable package.json is the consumer's problem, not ours — treat it as no config
      // and let prettier surface its own error.
      .flatMap((content) => Try(() => JSON.parse(content) as { prettier?: unknown } | null).toOption())
      // Prettier skips a falsy key, such as `false`, and looks at the config files.
      .flatMap((pkg) => Option(pkg?.prettier).filter(Boolean))
      .fold(
        () => false,
        () => true,
      )
  )
}

/** `dir` and every ancestor up to the filesystem root, nearest first. */
function ancestorDirs(dir: string): List<string> {
  const parent = dirname(dir)
  return parent === dir ? List([dir]) : List([dir]).concat(ancestorDirs(parent))
}

/**
 * True when the consumer already has a prettier config that prettier would discover on its own.
 *
 * Searches `startDir` and every ancestor, mirroring prettier's own upward walk. The ancestor walk
 * is what makes this safe in a monorepo: a package with no local `.prettierrc` still inherits the
 * workspace root's, and we must not clobber that with `--config`. Exported for testing.
 */
export function consumerHasPrettierConfig(startDir: string = targetDir): boolean {
  return !ancestorDirs(startDir).filter((dir) => hasPrettierConfigFile(dir) || packageJsonDeclaresPrettier(dir)).isEmpty
}

/**
 * The `--config` value for `format`, or None to leave prettier's discovery alone.
 *
 * ts-builds ships a prettier config but `format` used to spawn a bare `prettier .`, so a consumer
 * with no config of their own silently got prettier's stock defaults (80 columns, semicolons,
 * single-quote handling) instead of ts-builds' house style. We now fall back to the bundled config
 * — but ONLY when the consumer has none, because an explicit `--config` disables discovery
 * entirely and would otherwise override a config they deliberately wrote.
 */
export function prettierConfigArg(): Option<string> {
  return consumerHasPrettierConfig() ? Option.none<string>() : bundledPrettierConfigPath()
}

/** True when `dir` is a workspace root: it has `pnpm-workspace.yaml`, or a package.json with `workspaces`. */
function isWorkspaceRoot(dir: string): boolean {
  if (Fs.existsSync(join(dir, "pnpm-workspace.yaml"))) return true
  return Fs.readFileSync(join(dir, "package.json"))
    .toOption()
    .flatMap((content) => Try(() => JSON.parse(content) as { workspaces?: unknown } | null).toOption())
    .flatMap((pkg) => Option(pkg?.workspaces))
    .fold(
      () => false,
      () => true,
    )
}

/** The folder a config has to be in, or under, to be the project's own: the workspace's, else the repo's. */
function projectRoot(): string {
  const dirs = ancestorDirs(targetDir)
  return dirs
    .find((dir) => isWorkspaceRoot(dir))
    .orElse(() => dirs.find((dir) => existsSync(join(dir, ".git"))))
    .getOrElse(() => targetDir)
}

const isInProject = (path: string): boolean => !cwdEscapesPackageRoot(path, projectRoot())

/**
 * The enclosing workspace root's `.prettierignore`, when `startDir` is a package inside a workspace
 * and that file exists. Exported for testing.
 *
 * `format` runs prettier from the package's own directory, and prettier reads `.prettierignore` only
 * from there. So an ignore rule a monorepo states once at its root (a generated file, a vendored
 * snapshot) applied when the repo was formatted from the root and NOT when each package formatted
 * itself: the per-package `format` rewrote the generated file and `format:check` failed on it. Only
 * strict ancestors are searched, because a package that is itself the root already passes its own
 * `./.prettierignore`. Patterns in an `--ignore-path` file resolve relative to that file (prettier 3),
 * so the root's patterns mean the same thing from inside a package.
 */
export function workspacePrettierIgnorePath(startDir: string = targetDir): Option<string> {
  return ancestorDirs(startDir)
    .drop(1)
    .find((dir) => isWorkspaceRoot(dir))
    .map((root) => join(root, ".prettierignore"))
    .filter((path) => Fs.existsSync(path))
}

/**
 * prettier CLI args for `format` / `format:check`.
 *
 * prettier only auto-discovers the CONSUMER's `./.prettierignore` — never ours — so a bare
 * `prettier .` still walks into `pnpm-lock.yaml` (and dist/coverage) in every consuming repo. We
 * pass our bundled ignore explicitly. An explicit `--ignore-path` OVERRIDES prettier's default
 * discovery (verified, prettier 3.9), so we ALSO pass the consumer's `./.prettierignore`: the two
 * compose additively, and a missing consumer file is tolerated silently. Net — lockfiles/build
 * output are ignored for every consumer with no per-repo `.prettierignore` needed, while the
 * consumer's own entries still apply.
 *
 * `workspaceIgnore` adds the enclosing workspace root's `.prettierignore` the same additive way, so a
 * package ignores what its monorepo ignores (see `workspacePrettierIgnorePath`).
 *
 * `bundledConfig` is the same idea for style rather than ignores: Some only when the consumer has
 * no prettier config of their own (see `prettierConfigArg`), so we fill the gap without ever
 * overriding a config they wrote.
 *
 * Bundled paths are quoted because `runCommand` runs one shell command line (the shell strips the
 * quotes), keeping them correct when the install path contains spaces.
 */
export function prettierFormatArgs(
  check: boolean,
  bundledIgnore: Option<string> = bundledPrettierIgnorePath(),
  bundledConfig: Option<string> = prettierConfigArg(),
  workspaceIgnore: Option<string> = workspacePrettierIgnorePath(),
): ReadonlyArray<string> {
  const base = List([check ? "--check" : "--write", "."])
  // Any explicit --ignore-path turns off prettier's own discovery of ./.prettierignore (and of
  // ./.gitignore, which ts-builds has never re-added), so once one is passed the consumer's
  // ./.prettierignore must be passed too.
  const explicit = List([bundledIgnore, workspaceIgnore]).flatMap((path) =>
    path.fold(
      () => List.empty<string>(),
      (p) => List(["--ignore-path", `"${p}"`]),
    ),
  )
  const ignoreArgs = explicit.isEmpty ? explicit : explicit.concat(List(["--ignore-path", ".prettierignore"]))
  const configArgs = bundledConfig.fold(
    () => List.empty<string>(),
    (path) => List(["--config", `"${path}"`]),
  )
  return base.concat(ignoreArgs).concat(configArgs).toArray()
}

export async function runFormat(check = false): Promise<number> {
  const { format } = loadConfig()
  return formatToolProblem(format).fold(
    () => (format.tool === "oxfmt" ? runOxfmt(check, format.toolSet) : runPrettier(check)),
    (problem) => {
      console.error(problem)
      return Promise.resolve(2)
    },
  )
}

function runPrettier(check: boolean): Promise<number> {
  if (packageJsonOf("prettier").isSome()) return runCommand("prettier", prettierFormatArgs(check))
  console.error("✗ Prettier is not installed, and ts-builds.config.json asks for it. Run: pnpm add -D prettier")
  return Promise.resolve(2)
}

const OUR_PRETTIER_CONFIG = "ts-builds/prettier"

/** The whole content of a config that only names ts-builds' style, or re-exports it. */
const ONLY_OURS = [
  /^(["']?)ts-builds\/prettier\1$/,
  /^export \{ default \} from (["'])ts-builds\/prettier\1;?$/,
  /^(?:export default|module\.exports =) (["'])ts-builds\/prettier\1;?$/,
  /^module\.exports = require\((["'])ts-builds\/prettier\1\);?$/,
  /^import (\w+) from (["'])ts-builds\/prettier\2;?\s+export default \1;?$/,
]

/** A config without its block comments and its whole-line `//` and `#` comments. */
const withoutComments = (content: string): string =>
  content
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*(?:\/\/|#).*$/gm, "")
    .trim()

/** True when the config is ts-builds' style as it is. One that extends it has settings of its own. */
function isOurPrettierConfig(path: string): boolean {
  return Fs.readFileSync(path)
    .toOption()
    .exists((content) =>
      path.endsWith("package.json")
        ? Try(() => (JSON.parse(content) as { prettier?: unknown }).prettier === OUR_PRETTIER_CONFIG).getOrElse(
            () => false,
          )
        : ONLY_OURS.some((pattern) => pattern.test(withoutComments(content))),
    )
}

/** The config Prettier would use, when it's the project's own and not ts-builds'. oxfmt doesn't read either. */
export function ownPrettierConfig(startDir: string = targetDir): Option<string> {
  return ancestorDirs(startDir)
    .find((dir) => hasPrettierConfigFile(dir) || packageJsonDeclaresPrettier(dir))
    .map((dir) => {
      const packageJson = join(dir, "package.json")
      if (packageJsonDeclaresPrettier(dir)) return packageJson
      return PRETTIER_CONFIG_FILES.map((name) => join(dir, name))
        .find((path) => Fs.existsSync(path))
        .getOrElse(() => packageJson)
    })
    .filter((path) => !isOurPrettierConfig(path))
}

/** ts-builds' `oxfmt-config.json`, the same style as its Prettier config. */
export function bundledOxfmtConfigPath(): string {
  return fileURLToPath(new URL("../oxfmt-config.json", import.meta.url))
}

/**
 * oxfmt CLI args: the same ignore files as Prettier, and ts-builds' style when the project has no oxfmt config.
 * That style leaves TOML alone, as Prettier does. A project's own config decides for itself.
 * Not quoted, because oxfmt runs without a shell.
 */
export function oxfmtArgs(check: boolean, config: Option<string>, ignores: List<string>): ReadonlyArray<string> {
  return List([check ? "--check" : "--write", "."])
    .concat(ignores.flatMap((path) => List(["--ignore-path", path])))
    .concat(config.map((path) => List(["-c", path, "!**/*.toml"])).getOrElse(() => List.empty<string>()))
    .toArray()
}

async function runOxfmt(check: boolean, toolSet: boolean): Promise<number> {
  const oxfmt = installedOxcTool("oxfmt")
  if (oxfmt.isNone()) {
    console.error(notInstalled("oxfmt"))
    return 2
  }
  const hasConfig = nearestOxcConfig("oxfmt").isSome()
  const prettierConfig = ownPrettierConfig().filter((path) => !hasConfig || (!toolSet && isInProject(path)))
  if (prettierConfig.isSome()) {
    // Formatting with ts-builds' style would silently drop the project's.
    prettierConfig.forEach((path) =>
      console.error(
        hasConfig
          ? `✗ This project has both ${path} and an oxfmt config. Delete the one you don't use, or name the tool in ` +
              `ts-builds.config.json: "format": { "tool": "oxfmt" } or "prettier".`
          : `✗ oxfmt doesn't read ${path}. Run "npx oxfmt --migrate prettier" to turn it into an oxfmt config, or keep ` +
              `Prettier: set "format": { "tool": "prettier" } in ts-builds.config.json and run: pnpm add -D prettier`,
      ),
    )
    return 2
  }
  const ignores = List([bundledPrettierIgnorePath(), workspacePrettierIgnorePath(), Option(".prettierignore")])
    .flatMap((path) => path.toList())
    .filter((path) => existsSync(resolve(targetDir, path)))
  const config = hasConfig ? Option.none<string>() : Option(bundledOxfmtConfigPath())
  return oxfmt.fold(
    () => Promise.resolve(2),
    async ({ script }) => (await runScript(script, oxfmtArgs(check, config, ignores), false)).code,
  )
}

/**
 * Await a full write to a stream before resolving.
 *
 * Under a task runner (Turbo, nx) stdout is a pipe. Writing a large buffer with
 * `stream.write(data)` and then letting the process exit can truncate the tail
 * on a pipe — a documented case, and this repo already treats Windows pipe/handle
 * quirks as real (see {@link cleanDir}). The write callback fires once the chunk
 * has been flushed to the underlying resource, so awaiting it before the CLI calls
 * `process.exit` guarantees the stylish output lands intact.
 *
 * Tradeoff: if the reader stops reading WITHOUT closing the pipe, the callback never
 * fires and this would hang. That's rare (a closed reader raises EPIPE, which rejects
 * — the caller catches it); a wedged-open reader is not worth guarding against here.
 *
 * A closed downstream pipe (`ts-builds lint | head`) delivers the failure on TWO
 * channels: the write callback AND a stream `'error'` event. With no `'error'`
 * listener Node treats the event as unhandled and throws, killing the process before
 * the caller can react — so we attach a one-shot noop listener to absorb the event;
 * the callback still rejects the promise, which the caller handles.
 */
function writeAll(stream: NodeJS.WritableStream, data: string): Promise<void> {
  return new Promise((resolve, reject) => {
    stream.once("error", () => {})
    stream.write(data, (err) => (err ? reject(err) : resolve()))
  })
}

/** What `lint` covers: `srcDir`, plus `testDir` when `lint.includeTests` is on and it exists. */
export function lintTargets(config: ResolvedConfig, dir: string): string[] {
  return config.lint.includeTests && existsSync(resolve(dir, config.testDir))
    ? [config.srcDir, config.testDir]
    : [config.srcDir]
}

const isInside = (file: string, directory: string): boolean => {
  const path = relative(directory, file)
  return path !== "" && path !== ".." && !path.startsWith(`..${sep}`)
}

const notInTsconfig = (result: { messages: ReadonlyArray<{ fatal?: boolean; message: string }> }): boolean =>
  result.messages.some(
    (message) => message.fatal === true && message.message.includes("was not found by the project service"),
  )

/**
 * Lint `srcDir`, and `testDir` with `lint.includeTests`.
 *
 * Test files no tsconfig includes each fail to parse under a type-aware config. They still
 * count as errors, but print as one message that names the fix, not one parse error per file.
 *
 * With `lint.tool` "oxlint" (the default), see `lintWithOxlint`. The rest is about "eslint".
 *
 * Preset path (`useProjectEslint: false`): runs ESLint through its Node
 * API in a single pass, so we get the familiar stylish output AND exact issue
 * counts for the `.ts-builds/lint-report.json` sidecar that `lint:summary`
 * aggregates. `import("eslint")` loads the copy the project installed, which is an optional
 * peer dependency of ts-builds. A project on another ESLint major sets `useProjectEslint: true`.
 *
 * Project path (`useProjectEslint: true`): keeps the spawn to the consumer's eslint
 * (which may be a different major with a different Node API). That path writes NO
 * sidecar and prints no warning; those packages simply don't appear in `lint:summary`
 * (documented). Returns ESLint's own exit code; `lint.maxWarnings` is passed as `--max-warnings`.
 *
 * Exit codes are RETURNED, never `process.exit`ed: `runLint` runs in-process inside
 * the `validate` chain (see runner.ts), so exiting here would kill the chain with no
 * `✗ lint failed` line. `cli.ts` owns process exit. Bundled path: 1 iff errorCount>0 or
 * warnings exceed `lint.maxWarnings`, 0 otherwise, 2 on an invalid `lint.maxWarnings` (before
 * linting, no sidecar) or a thrown analysis error (bad config, no matching
 * files) — the analysis phase is guarded, not just `lintFiles`, so a throw in the
 * constructor/`outputFixes` writes a `fatal` sidecar (so a stale prior report can't
 * green-light CI) rather than leaking an unhandled rejection. Once the report is
 * written, PRINTING is best-effort: a formatter bug or closed pipe neither overwrites
 * the report with a fatal one nor changes the returned code.
 */
export async function runLint(check = false): Promise<number> {
  const config = loadConfig()
  const fix = !check
  const invalidLimit = lintToolProblem(config.lint).orElse(() => maxWarningsProblem(config.lint.maxWarnings))
  if (invalidLimit.isSome()) {
    console.error(invalidLimit.getOrElse(() => ""))
    // The project path never writes a sidecar; the bundled one must replace any old report.
    if (!config.lint.useProjectEslint)
      await writeLintReport(fatalLintReport(fix, readPackageName(targetDir)), targetDir)
    return 2
  }

  if (config.lint.useProjectEslint) {
    if (packageJsonOf("eslint").isNone()) {
      // npx would download the latest ESLint and run that.
      console.error(NO_ESLINT)
      return 2
    }
    const limit = config.lint.maxWarnings.fold(
      () => [],
      (max) => ["--max-warnings", String(max)],
    )
    return runCommand("npx eslint", [...(check ? [] : ["--fix"]), ...limit, ...lintTargets(config, targetDir)])
  }

  const pkg = readPackageName(targetDir)
  const linted = await Try.fromPromise(
    config.lint.tool === "oxlint" ? lintWithOxlint(config, fix, pkg) : lintWithNodeApi(config, fix, pkg),
  )
  return linted.fold(
    async (err) => {
      console.error(err.message)
      await writeLintReport(fatalLintReport(fix, pkg), targetDir)
      return 2
    },
    ({ report, toolCode }) => {
      warningLimitMessage(report, config.lint.maxWarnings, config.lint.tool).forEach((message) =>
        console.error(message),
      )
      return Promise.resolve(Math.max(toolCode, lintExitCode(report, config.lint.maxWarnings)))
    },
  )
}

/** A `lint.maxWarnings` that isn't a non-negative integer. The config is JSON, so the type isn't a guarantee. */
export function maxWarningsProblem(maxWarnings: Option<number>): Option<string> {
  return maxWarnings
    .filter((max) => !Number.isInteger(max) || max < 0)
    .map(
      (max) =>
        `✗ lint.maxWarnings in ts-builds.config.json must be a whole number of 0 or more, not ${JSON.stringify(max)}`,
    )
}

/** A finished lint. `toolCode` is 1 when the linter itself failed the run, for a reason the report may not show. */
type Linted = { readonly report: LintReport; readonly toolCode: 0 | 1 }

/** 1 for any error, or for more warnings than `lint.maxWarnings` allows; 0 otherwise. */
export function lintExitCode(
  report: Pick<LintReport, "errorCount" | "warningCount">,
  maxWarnings: Option<number>,
): number {
  if (report.errorCount > 0) return 1
  return maxWarnings.exists((max) => report.warningCount > max) ? 1 : 0
}

/** The line explaining a warnings-only failure: ESLint's own `--max-warnings` message, plus the count. */
export function warningLimitMessage(
  report: Pick<LintReport, "errorCount" | "warningCount">,
  maxWarnings: Option<number>,
  tool: ResolvedConfig["lint"]["tool"],
): Option<string> {
  return maxWarnings
    .filter((max) => report.errorCount === 0 && report.warningCount > max)
    .map(
      (max) =>
        `✗ ${tool === "oxlint" ? "Oxlint" : "ESLint"} found too many warnings (maximum: ${max}): ${report.warningCount}. Set by lint.maxWarnings.`,
    )
}

/**
 * An ESLint config beside an Oxlint one, when the project hasn't said which linter it uses. Running Oxlint would
 * drop the ESLint rules without a word, so it has to say. A config above the project doesn't count.
 */
const twoLintConfigs = (config: ResolvedConfig, oxlintConfig: string): Option<string> =>
  config.lint.toolSet
    ? Option.none<string>()
    : nearestEslintConfig(targetDir)
        .filter(isInProject)
        .map(
          (path) =>
            `✗ This project has both ${relative(targetDir, path)} and ${relative(targetDir, oxlintConfig)}. Delete the ` +
            `one you don't use, or name the linter in ts-builds.config.json: "lint": { "tool": "oxlint" } or "eslint".`,
        )

/** Without a config Oxlint runs its own defaults, so lint would pass with none of the preset's rules on. */
const noOxlintConfig = (): string =>
  nearestEslintConfig(targetDir).fold(
    () => '✗ No Oxlint config found. Create oxlint.config.ts with: export { default } from "ts-builds/oxlint-functype"',
    (path) =>
      `✗ ts-builds lints with Oxlint, which doesn't read ${relative(targetDir, path)}. Move its rules to ` +
      `oxlint.config.ts, or keep ESLint: set "lint": { "tool": "eslint" } in ts-builds.config.json and run: ${ESLINT_INSTALL}`,
  )

/**
 * Lints with Oxlint, writes the sidecar, prints, and sends telemetry. A throw is fatal, as with ESLint:
 * an Oxlint that can't start, or that finds no files, must not pass. The exit code is Oxlint's own, which is
 * also 1 for warnings alone when the project's Oxlint config limits them.
 */
async function lintWithOxlint(config: ResolvedConfig, fix: boolean, pkg: string): Promise<Linted> {
  const { script, version } = installedOxcTool("oxlint").orThrow(new Error(notInstalled("oxlint")))
  const oxlintConfig = nearestOxcConfig("oxlint").orThrow(new Error(noOxlintConfig()))
  twoLintConfigs(config, oxlintConfig).forEach((problem) => invariant(false, problem))
  const args = ["-f", "json", ...(fix ? ["--fix"] : []), ...lintTargets(config, targetDir)]
  const startedAt = performance.now()
  const { code, stdout } = await runScript(script, args, true, oxlintEnv())
  const durationMs = performance.now() - startedAt
  const output = readOxlintOutput(stdout).orThrow((error) => error)
  const results = toEslintResults(output)
  const report = { ...buildLintReport(results, fix, pkg), fileCount: output.number_of_files }
  invariant(code === 0 || results.length > 0, `✗ Oxlint exited with code ${code} and reported nothing`)
  await writeLintReport(report, targetDir)
  void (await Try.fromPromise(writeAll(process.stdout, formatResults(results))))
  if (code !== 0 && report.errorCount === 0) {
    console.error(`✗ Oxlint found more warnings than its own config allows: ${report.warningCount}.`)
  }
  // Opt-in, and off unless TS_BUILDS_TELEMETRY=1. Never throws or changes the exit code.
  await reportLintTelemetry({
    results: withEslintRuleNames(results),
    fileCount: output.number_of_files,
    fix,
    durationMs,
    packageName: packageJsonName(targetDir),
    linter: { name: "oxlint", version },
    dir: targetDir,
    configFor: () => printOxlintConfig(script, TELEMETRY_TIMEOUT_MS),
  })
  return { report, toolCode: code === 0 ? 0 : 1 }
}

const NO_ESLINT = `✗ ESLint is not installed, and ts-builds.config.json asks for it. Run: ${ESLINT_INSTALL}`

/** Lints through ESLint's Node API, writes the sidecar, prints, and sends telemetry. A throw is fatal. */
async function lintWithNodeApi(config: ResolvedConfig, fix: boolean, pkg: string): Promise<Linted> {
  packageJsonOf("eslint").orThrow(new Error(NO_ESLINT))
  const { ESLint } = await import("eslint")
  const eslint = new ESLint({ fix, cwd: targetDir })
  const startedAt = performance.now()
  const results = await eslint.lintFiles(lintTargets(config, targetDir))
  if (fix) await ESLint.outputFixes(results)
  const durationMs = performance.now() - startedAt

  // Persist the sidecar BEFORE printing: a broken pipe (`ts-builds lint | head`)
  // must not lose an already-computed report or downgrade a real result to fatal.
  const report = buildLintReport(results, fix, pkg)
  await writeLintReport(report, targetDir)

  // Printing is best-effort: a formatter bug or a closed pipe must not overwrite the
  // saved report with a fatal one nor change the real exit code.
  void (await Try.fromPromise(printLintResults(eslint, results, config)))

  // Opt-in, and off unless TS_BUILDS_TELEMETRY=1. Never throws or changes the exit code.
  const firstFile = results.at(0)?.filePath
  await reportLintTelemetry({
    results,
    fix,
    durationMs,
    packageName: packageJsonName(targetDir),
    linter: { name: "eslint", version: ESLint.version },
    dir: targetDir,
    configFor: () => (firstFile === undefined ? Promise.resolve(undefined) : eslint.calculateConfigForFile(firstFile)),
  })
  return { report, toolCode: 0 }
}

async function printLintResults(
  eslint: ESLint,
  results: ReadonlyArray<ESLint.LintResult>,
  config: ResolvedConfig,
): Promise<void> {
  const testDir = resolve(targetDir, config.testDir)
  const unparsed = config.lint.includeTests
    ? results.filter((result) => isInside(result.filePath, testDir) && notInTsconfig(result))
    : []
  const formatter = await eslint.loadFormatter("stylish")
  const output = await formatter.format(results.filter((result) => !unparsed.includes(result)))
  if (output) await writeAll(process.stdout, output)
  if (unparsed.length > 0)
    await writeAll(
      process.stdout,
      `\n✗ ${unparsed.length} file(s) in ${config.testDir} aren't in a tsconfig, so type-aware rules can't read them.\n  Add "${relative(targetDir, testDir).split(sep).join("/")}/**/*" to "include" in tsconfig.json, or point parserOptions.project at a tsconfig.eslint.json that has it.\n`,
    )
}

/**
 * Type-checks with the project's TypeScript. With telemetry on, tsc's output goes through here to be counted,
 * then prints unchanged. tsc drops its colors when it isn't writing to a terminal, so `--pretty` keeps them for
 * someone at one.
 */
export async function runTypecheck(): Promise<number> {
  if (!countsTypeErrors()) return runTsc(["--noEmit"])
  const startedAt = performance.now()
  const { code, stdout } = await captureTsc(["--noEmit", ...(process.stdout.isTTY ? ["--pretty"] : [])])
  const durationMs = performance.now() - startedAt
  void (await Try.fromPromise(writeAll(process.stdout, stdout)))
  await reportTypecheckTelemetry({
    stdout,
    exitCode: code,
    durationMs,
    packageName: packageJsonName(targetDir),
    dir: targetDir,
    compiler: declaresNativeTypeScript() ? "@typescript/native" : "typescript",
  })
  return code
}

export async function runTest(mode: "run" | "watch" | "coverage" | "ui" = "run"): Promise<number> {
  switch (mode) {
    case "watch":
      return runCommand("vitest", [])
    case "coverage":
      return runCommand("vitest", ["run", "--coverage"])
    case "ui":
      return runCommand("vitest", ["--ui"])
    default:
      return runCommand("vitest", ["run"])
  }
}

/**
 * Recursively map every file under `dir` to its mtime (ms). Returns an empty
 * map when `dir` doesn't exist. Best-effort: unreadable entries are skipped.
 */
export async function snapshotMtimes(dir: string): Promise<Map<string, number>> {
  return Map(await collectMtimes(dir))
}

/** Walks `dir` one entry at a time, so a large tree never opens many handles at once. */
async function collectMtimes(dir: string): Promise<ReadonlyArray<[string, number]>> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
  return entries.reduce<Promise<ReadonlyArray<[string, number]>>>(async (pending, entry) => {
    const acc = await pending
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return [...acc, ...(await collectMtimes(path))]
    const mtime = await statMtime(path)
    return mtime.fold(
      () => acc,
      (ms): ReadonlyArray<[string, number]> => [...acc, [path, ms]],
    )
  }, Promise.resolve([]))
}

async function statMtime(path: string): Promise<Option<number>> {
  return (await Try.fromPromise(stat(path))).toOption().map((s) => s.mtimeMs)
}

/**
 * Non-destructive clean: remove only the build outputs left *untouched* by the
 * latest build — orphans from a previous build whose source entry no longer
 * exists (including old content-hashed chunk files).
 *
 * A file is an orphan iff it was present in `before` AND its mtime is unchanged
 * afterwards: tsdown rewrites every current output, so anything it produced has
 * a newer mtime, and anything still bearing its pre-build mtime is stale. This
 * yields the same orphan-free result as `rm -rf dist` without ever unlinking a
 * file mid-build — see {@link runBuild}.
 *
 * Best-effort: a failed unlink leaves a (harmless) orphan rather than failing
 * the build.
 */
export async function pruneOrphans(distDir: string, before: Map<string, number>): Promise<void> {
  await Array.from(before).reduce<Promise<void>>(async (pending, [path, mtimeBefore]) => {
    await pending
    if ((await statMtime(path)).contains(mtimeBefore)) await rm(path, { force: true }).catch(() => undefined)
  }, Promise.resolve())
}

/**
 * Production build (or watch build, when `watch === true`).
 *
 * Three design choices worth knowing about before editing:
 *
 * 1. **Non-destructive clean (tsdown path).** Rather than `rm -rf dist` before
 *    building — which leaves a window where `dist/` is empty and a concurrent
 *    reader (e.g. a sibling package's tests executing this package's built
 *    output under a monorepo task runner) hits "Cannot find module" — we build
 *    over the existing `dist` with `--no-clean` (overriding `clean: true` in
 *    the shared tsdown base config, so outputs are overwritten in place and
 *    `dist` is never momentarily empty), then {@link pruneOrphans} removes
 *    files the build didn't touch. Same orphan-free result, no missing-file
 *    window. (Vite mode keeps the clean-before-build path for now.)
 *
 * 2. **Clean is done via Node's `fs.rm`, not a shelled-out `rimraf`.**
 *    See {@link cleanDir} — it handles the Windows transient-error cases
 *    that `rimraf` previously papered over, without dragging `rimraf` into
 *    consumers' install graphs.
 *
 * 3. **`NODE_ENV=production` is passed through `spawn`'s `env` option, not
 *    by assigning `process.env.NODE_ENV` in the parent process.** Mutating
 *    `process.env` would leak production semantics into any later code in
 *    the same process — fine for the one-shot CLI binary, dangerous when
 *    `runBuild` is imported into a long-lived runner. See `RunOptions.env`
 *    in `src/cli/process.ts` for the contract.
 *
 * Watch mode skips the clean (tsdown/vite manage their own watch output).
 */
export async function runBuild(watch = false): Promise<number> {
  const config = loadConfig()

  if (config.buildMode === "vite") {
    if (watch) return runCommand("vite", ["build", "--watch"])
    const cleanCode = await cleanDist()
    if (cleanCode !== 0) return cleanCode
    return runCommand("vite", ["build"])
  }

  if (watch) return runCommand("tsdown", ["--watch"])

  const distDir = join(targetDir, "dist")
  const before = await snapshotMtimes(distDir)
  const buildCode = await runCommand("tsdown", ["--no-clean"], { env: { NODE_ENV: "production" } })
  if (buildCode !== 0) return buildCode
  await pruneOrphans(distDir, before)
  return 0
}

export async function runDev(): Promise<number> {
  const config = loadConfig()
  return config.buildMode === "vite" ? runCommand("vite", []) : runCommand("tsdown", ["--watch"])
}
