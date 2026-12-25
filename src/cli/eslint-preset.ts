import { existsSync, readFileSync, statSync } from "node:fs"
import { dirname, join, resolve } from "node:path"

import { List, Option } from "functype"

export const BASE_PRESET = "ts-builds/eslint"
export const FUNCTYPE_PRESET = "ts-builds/eslint-functype"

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
