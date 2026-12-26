import { existsSync, readFileSync, statSync } from "node:fs"
import { dirname, join, resolve } from "node:path"

import { List, Option } from "functype"

import type { LintTool } from "./config"
import { nearestOxcConfig } from "./oxc"

export const BASE_PRESET = "ts-builds/eslint"
export const FUNCTYPE_PRESET = "ts-builds/eslint-functype"

export const OXLINT_BASE_PRESET = "ts-builds/oxlint"
export const OXLINT_FUNCTYPE_PRESET = "ts-builds/oxlint-functype"

/** What a project that lints with ESLint installs: ESLint, and what ts-builds' ESLint presets load. */
export const ESLINT_INSTALL =
  "pnpm add -D eslint @eslint/js typescript-eslint typescript@^6.0.3 eslint-config-functype eslint-config-prettier " +
  "eslint-plugin-prettier eslint-plugin-simple-import-sort globals prettier"

/** The modules that bring functype rules: the preset, or the plugin a config sets up by hand. */
export const FUNCTYPE_RULE_SOURCES = List([FUNCTYPE_PRESET, "eslint-plugin-functype"])

const EXTENSIONS = List(["js", "mjs", "cjs", "ts", "mts", "cts"])

/** ESLint's flat config filenames, in the order ESLint looks for them. */
const CONFIG_NAMES = EXTENSIONS.map((ext) => `eslint.config.${ext}`)

/** The config `init` writes when a project has none. */
export const FUNCTYPE_CONFIG_SOURCE = `import functypeConfig from "${FUNCTYPE_PRESET}"

export default [...functypeConfig]
`

const isFile = (path: string): boolean => existsSync(path) && statSync(path).isFile()

/** The `eslint.config.*` ESLint uses for `dir`: the nearest one, looking up from `dir`. */
export function nearestEslintConfig(dir: string): Option<string> {
  const parent = dirname(dir)
  return CONFIG_NAMES.map((name) => join(dir, name))
    .find(isFile)
    .fold(() => (parent === dir ? Option.none<string>() : nearestEslintConfig(parent)), Option)
}

/** What `init` and `doctor` need to know about each linter: its presets, and where its config is. */
export type LinterSetup = {
  readonly base: string
  readonly functype: string
  readonly ruleSources: List<string>
  readonly configNames: string
  readonly configFile: string
  readonly configSource: string
  readonly nearestConfig: (dir: string) => Option<string>
}

const LINTERS: Readonly<Record<LintTool, LinterSetup>> = {
  eslint: {
    base: BASE_PRESET,
    functype: FUNCTYPE_PRESET,
    ruleSources: FUNCTYPE_RULE_SOURCES,
    configNames: "eslint.config.*",
    configFile: "eslint.config.mjs",
    configSource: FUNCTYPE_CONFIG_SOURCE,
    nearestConfig: nearestEslintConfig,
  },
  oxlint: {
    base: OXLINT_BASE_PRESET,
    functype: OXLINT_FUNCTYPE_PRESET,
    ruleSources: List([OXLINT_FUNCTYPE_PRESET, "eslint-plugin-functype/oxlint"]),
    configNames: "oxlint.config.ts",
    configFile: "oxlint.config.ts",
    configSource: `export { default } from "${OXLINT_FUNCTYPE_PRESET}"\n`,
    nearestConfig: (dir) => nearestOxcConfig("oxlint", dir),
  },
}

/** The setup for `lint.tool`. An unknown value counts as Oxlint here; `lint` is what rejects it. */
export const linterFor = (tool: string): LinterSetup => (tool === "eslint" ? LINTERS.eslint : LINTERS.oxlint)

/** The file a relative import names: as written, with an extension added, or a directory's index file. */
const resolveLocal = (path: string): Option<string> =>
  List([path])
    .concat(EXTENSIONS.map((ext) => `${path}.${ext}`))
    .concat(EXTENSIONS.map((ext) => join(path, `index.${ext}`)))
    .find(isFile)

/**
 * Every module `configPath` imports, following relative imports into the project's own files, so a
 * config that re-exports a shared one is judged by the presets it really loads.
 *
 * TypeScript's own scanner reads the imports, so a preset named in a comment doesn't count, and
 * `import`, `export … from`, `require()` and `import()` all do. It's loaded here, not at the top,
 * because only `init` and `doctor` need it.
 */
export async function eslintConfigImports(configPath: string): Promise<List<string>> {
  const { default: ts } = await import("typescript")
  const importsOf = (path: string): List<string> =>
    List(ts.preProcessFile(readFileSync(path, "utf-8"), true, true).importedFiles).map((file) => file.fileName)

  const collect = (path: string, seen: List<string>): List<string> => {
    const visited = seen.add(path)
    const imports = importsOf(path)
    return imports
      .filter((name) => name.startsWith("."))
      .flatMap((name) => resolveLocal(resolve(dirname(path), name)).toList())
      .filter((file) => !visited.contains(file))
      .foldLeft(imports)((found, file) => found.concat(collect(file, visited)))
  }

  return collect(configPath, List.empty<string>())
}
