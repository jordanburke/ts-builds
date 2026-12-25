import { existsSync, readFileSync, realpathSync } from "node:fs"
import { dirname, join } from "node:path"

import { List, Option, Try } from "functype"

/** The first eslint-plugin-functype 2.x minor whose rules target functype 2. 2.127 to 2.199 target 1.x. */
const FUNCTYPE_2_PLUGIN_MINOR = 200

/** The functype major a given eslint-plugin-functype targets. None for a major this release doesn't know. */
export function pluginFunctypeMajor(version: string): Option<number> {
  return Option(/^(\d+)\.(\d+)\./.exec(version))
    .filter((match) => Number(match[1]) === 2)
    .map((match) => (Number(match[2]) >= FUNCTYPE_2_PLUGIN_MINOR ? 2 : 1))
}

/** The first number in a version or a simple range: `^2.0.0` is 2. */
const leadingMajor = (range: string): Option<number> => Option(/\d+/.exec(range)).map((match) => Number(match[0]))

// One semver comparator: an operator, a major, and an optional rest such as `.6.0-next.1` or `.x`.
const COMPARATOR = /^(\^|~|>=|<=|>|<|=)?v?(\d+)((?:\.(?:\d+|[xX*])){0,2})(?:[-+][\w.+-]*)?$/

function comparatorAllows(comparator: string, major: number): Option<boolean> {
  return Option(COMPARATOR.exec(comparator)).map((match) => {
    const bound = Number(match[2])
    const rest = match[3] ?? ""
    switch (match[1]) {
      case ">=":
        return major >= bound
      case "<=":
        return major <= bound
      case ">":
        // `>1` means 2.0.0 and up, but `>1.5.0` still allows 1.6.0.
        return rest === "" ? major > bound : major >= bound
      case "<":
        return /[1-9]/.test(rest) ? major <= bound : major < bound
      default:
        return major === bound
    }
  })
}

/** `Some(all)` once every part is known, None as soon as one isn't. */
const combine = (parts: List<Option<boolean>>, join: (a: boolean, b: boolean) => boolean, start: boolean) =>
  parts.foldLeft(Option(start))((acc, part) => acc.flatMap((a) => part.map((b) => join(a, b))))

/**
 * Whether a package.json range allows any version of `major`. None when the range alone can't say:
 * `*`, a dist-tag, or a `catalog:`, `workspace:` or `npm:` specifier.
 */
export function rangeAllowsMajor(range: string, major: number): Option<boolean> {
  const alternatives = List(range.split("||")).map((alternative) => {
    const comparators = alternative
      .trim()
      .replace(/^(\S+)\s+-\s+(\S+)$/, ">=$1 <=$2")
      .replace(/([<>=^~])\s+/g, "$1")
    return combine(
      List(comparators.split(/\s+/)).map((comparator) => comparatorAllows(comparator, major)),
      (a, b) => a && b,
      true,
    )
  })
  return combine(alternatives, (a, b) => a || b, false)
}

type InstalledPackage = { dir: string; version: string; dependencies: Record<string, string> }

/** The `name` that Node resolves from `dir`, found by walking up `node_modules`, or None. */
function findInstalled(name: string, dir: string): Option<InstalledPackage> {
  const packageDir = join(dir, "node_modules", name)
  const manifest = join(packageDir, "package.json")
  if (existsSync(manifest)) {
    return Try(() => JSON.parse(readFileSync(manifest, "utf-8")) as Partial<InstalledPackage>)
      .toOption()
      .map(({ version = "", dependencies = {} }) => ({ dir: realpathSync(packageDir), version, dependencies }))
  }
  const parent = dirname(dir)
  return parent === dir ? Option.none() : findInstalled(name, parent)
}

/** The functype version installed for `dir`. */
export const installedFunctypeMajor = (dir: string): Option<number> =>
  findInstalled("functype", dir).flatMap(({ version }) => leadingMajor(version))

export type FunctypeTarget = { tool: string; major: number }

/**
 * The installed lint tools and the functype major each targets: ts-builds, the plugin it loads, and
 * a plugin the project installs itself. ts-builds says so through its own functype dependency. The
 * plugin declares nothing, so its version decides. Both matter: ts-builds 4.7's plugin range also
 * accepts the functype 2 plugin.
 */
export function installedFunctypeTargets(dir: string): List<FunctypeTarget> {
  const tsBuilds = findInstalled("ts-builds", dir)
  const fromTsBuilds = tsBuilds.flatMap(({ version, dependencies }) =>
    Option(dependencies.functype)
      .flatMap(leadingMajor)
      .map((major) => ({ tool: `ts-builds ${version}`, major })),
  )
  const plugins = List([tsBuilds.map((installed) => installed.dir), Option(dir)])
    .flatMap((from) => from.flatMap((start) => findInstalled("eslint-plugin-functype", start)).toList())
    .map(({ version }) => version)
    .distinct()
    .flatMap((version) =>
      pluginFunctypeMajor(version)
        .map((major) => ({ tool: `eslint-plugin-functype ${version}`, major }))
        .toList(),
    )
  return fromTsBuilds.toList().concat(plugins)
}
