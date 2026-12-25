import { relative } from "node:path"

import { List, Option } from "functype"

import type { CheckResult } from "./commands/doctor"
import type { LintTool } from "./config"
import { eslintConfigImports, linterFor, type LinterSetup } from "./eslint-preset"
import type { FunctypeTarget } from "./functype-target"
import { installedFunctypeMajor, installedFunctypeTargets, rangeAllowsMajor } from "./functype-target"

export type DependencyFields = {
  dependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
}

type Declaration = { field: string; range: string }

/** Where package.json declares functype. devDependencies don't count: they aren't the package's own style. */
export function functypeDeclarations(pkg: DependencyFields): List<Declaration> {
  return List([
    { field: "dependencies", range: Option(pkg.dependencies?.functype) },
    { field: "peerDependencies", range: Option(pkg.peerDependencies?.functype) },
  ]).flatMap(({ field, range }) => range.map((value) => ({ field, range: value })).toList())
}

const functypeRuleSource = (imports: List<string>, linter: LinterSetup): Option<string> =>
  linter.ruleSources.find((source) => imports.contains(source))

/** Whether a config loads the base preset and nothing that brings functype rules. */
export const usesBasePresetOnly = (imports: List<string>, linter: LinterSetup): boolean =>
  imports.contains(linter.base) && functypeRuleSource(imports, linter).isEmpty

async function checkPreset(dir: string, linter: LinterSetup): Promise<CheckResult> {
  return linter.nearestConfig(dir).fold(
    () =>
      Promise.resolve<CheckResult>({
        severity: "warning",
        message: `No ${linter.configNames} found -- run "ts-builds init" to create one with ${linter.functype}`,
      }),
    async (path): Promise<CheckResult> => {
      const name = relative(dir, path)
      const imports = await eslintConfigImports(path)
      if (usesBasePresetOnly(imports, linter)) {
        return {
          severity: "error",
          message:
            `${name} imports ${linter.base}, which has no functype rules, but package.json declares functype. ` +
            `Fix: import "${linter.functype}" instead`,
        }
      }
      return functypeRuleSource(imports, linter).fold<CheckResult>(
        () => ({ severity: "info", message: `${name} does not use the ${linter.base} base preset` }),
        (source) => ({ severity: "info", message: `${name} uses ${source}` }),
      )
    },
  )
}

/** The ts-builds range to install for each functype major. */
const TS_BUILDS_FOR_FUNCTYPE = List([
  { major: 2, range: "^5.0.0" },
  { major: 1, range: "^4.8.1" },
])

function checkMajor(dir: string, { field, range }: Declaration, targets: List<FunctypeTarget>): CheckResult {
  const subject = `functype "${range}"`
  const allows = (major: number): Option<boolean> =>
    rangeAllowsMajor(range, major).orElse(() => installedFunctypeMajor(dir).map((installed) => installed === major))

  if (targets.isEmpty || allows(1).isEmpty) {
    return {
      severity: "warning",
      message: `Could not check the functype major for ${subject} in ${field} -- install dependencies, then run doctor again`,
    }
  }

  const mismatched = targets.filter(({ major }) => !allows(major).contains(true))
  if (mismatched.isEmpty) {
    return {
      severity: "info",
      message: `${subject} matches ${targets
        .map(({ tool }) => tool)
        .toArray()
        .join(", ")}`,
    }
  }
  const fix = TS_BUILDS_FOR_FUNCTYPE.find(({ major }) => allows(major).contains(true)).fold(
    () => "install a ts-builds release that targets your functype major",
    (match) => `run "pnpm add -D ts-builds@${match.range}", which targets functype ${match.major}`,
  )
  const found = mismatched
    .map(({ tool, major }) => `${tool} targets functype ${major}`)
    .toArray()
    .join(", ")
  return {
    severity: "error",
    message: `${subject} in ${field} does not match the installed lint rules: ${found}. Fix: ${fix}`,
  }
}

/** Doctor's functype checks. Empty for a package that doesn't declare functype. */
export async function checkFunctype(
  dir: string,
  pkg: DependencyFields,
  tool: LintTool = "eslint",
): Promise<List<CheckResult>> {
  const declarations = functypeDeclarations(pkg)
  if (declarations.isEmpty) return List.empty<CheckResult>()
  const targets = installedFunctypeTargets(dir)
  return List([await checkPreset(dir, linterFor(tool))]).concat(
    declarations.map((declaration) => checkMajor(dir, declaration, targets)),
  )
}
