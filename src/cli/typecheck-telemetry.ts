import { Option } from "functype"

import {
  deliver,
  installedIn,
  installedVersion,
  type RunContext,
  runContext,
  telemetryMode,
  toolchainVersions,
  writeStderr,
} from "./telemetry"
import { declaresPackage } from "./typescript"

/**
 * The type-check half of the opt-in telemetry: how often each compiler error code fired in a
 * `ts-builds typecheck` run. Lint never sees a wrong method name or a wrong type, because those are
 * compiler errors. Same switches and endpoint as lint's, and the same promise: no source, message
 * text, member names or file paths.
 */

/** A receiver that only knows lint runs rejects this, rather than storing it as a clean lint. */
export const TYPECHECK_SCHEMA_VERSION = 2

export type TypecheckPayload = RunContext & {
  readonly schema: number
  readonly kind: "typecheck"
  readonly durationMs: number
  /** tsc's own. Nonzero with no `errors` means tsc itself failed. */
  readonly exitCode: number
  readonly versions: Readonly<Record<string, string>>
  /** Errors by code, such as `TS2339`. */
  readonly errors: Readonly<Record<string, number>>
  /** Errors for a member a functype type doesn't have, by type. Only when functype is installed. */
  readonly missingMembers?: Readonly<Record<string, number>>
}

export type TypecheckRun = {
  readonly stdout: string
  readonly exitCode: number
  readonly durationMs: number
  readonly packageName: Option<string>
  readonly dir: string
  /** The package whose `tsc` ran. */
  readonly compiler: "typescript" | "@typescript/native"
}

/**
 * The names tsc prints for functype's types. `SomeOf` and the like are what a narrowed value has. functype's
 * `Map` and `Set` are left out, because tsc prints the built-in ones the same way.
 */
const FUNCTYPE_TYPES: Readonly<Record<string, string>> = {
  Option: "Option",
  SomeOf: "Option",
  NoneOf: "Option",
  Either: "Either",
  LeftOf: "Either",
  RightOf: "Either",
  Try: "Try",
  SuccessOf: "Try",
  FailureOf: "Try",
  IO: "IO",
  UIO: "IO",
  RIO: "IO",
  Exit: "Exit",
  List: "List",
  LazyList: "LazyList",
  Lazy: "Lazy",
  Obj: "Obj",
  Ref: "Ref",
  Stack: "Stack",
  Tuple: "Tuple",
}

// oxlint-disable-next-line no-control-regex -- terminal colors start with an escape character
const COLOR = /\u001b\[[0-9;]*m/g

/** `file(1,2): error TS1: text`, or `file:1:2 - error TS1: text` with `--pretty`, or no file at all. A
 * line that starts with a number is source that `--pretty` quotes. */
const ERROR_LINE = /^(?!\d+ )(?:\S.*?(?:\(\d+,\d+\): |:\d+:\d+ - ))?error TS(\d+): (.*)$/gm

/** TS2339 and TS2551, which adds a suggestion. */
const MISSING_MEMBER = /^Property '.+?' does not exist on type '(.+)'\.(?: Did you mean .*)?\s*$/

/**
 * The name of a type printed as `Name<...>` or `NameCompanion`, and nothing for a type that only contains one, such as
 * `Option<number>[]` or a union: there the missing member isn't functype's.
 */
const wholeTypeName = (printed: string): string => {
  const generic = /^([A-Za-z]+)<(.*)>$/s.exec(printed.replaceAll("=>", ""))
  if (generic === null) return /^([A-Za-z]+)Companion$/.exec(printed)?.[1] ?? ""
  const depthAtEnd = (generic[2] ?? "")
    .split("")
    .reduce((depth, c) => (depth < 0 ? depth : depth + (c === "<" ? 1 : c === ">" ? -1 : 0)), 0)
  return depthAtEnd < 0 ? "" : (generic[1] ?? "")
}

const errorLines = (stdout: string): ReadonlyArray<{ readonly code: string; readonly text: string }> =>
  [...stdout.replace(COLOR, "").matchAll(ERROR_LINE)].map((m) => ({ code: `TS${m[1]}`, text: m[2] ?? "" }))

const tally = (names: ReadonlyArray<string>): Record<string, number> =>
  Object.fromEntries(
    [...new Set(names)].toSorted().map((name) => [name, names.filter((other) => other === name).length]),
  )

/** Errors by code. Pure, and key-sorted. An error's indented continuation lines aren't counted. */
export const typeErrorCounts = (stdout: string): Record<string, number> =>
  tally(errorLines(stdout).map((line) => line.code))

/** Errors for a member that a functype type, or its companion, doesn't have, by type. The member isn't kept. */
export const missingMembers = (stdout: string): Record<string, number> =>
  tally(
    errorLines(stdout).flatMap(({ text }) => {
      const name = wholeTypeName(MISSING_MEMBER.exec(text)?.[1] ?? "")
      return Object.hasOwn(FUNCTYPE_TYPES, name) ? [FUNCTYPE_TYPES[name] ?? name] : []
    }),
  )

export function buildTypecheckPayload(run: TypecheckRun, env: NodeJS.ProcessEnv): TypecheckPayload {
  // Only when the project lists it: ts-builds brings a functype for itself, and npm puts that one in the project's
  // node_modules.
  const functype = declaresPackage("functype", run.dir) ? installedVersion("functype", run.dir) : Option.none<string>()
  return {
    schema: TYPECHECK_SCHEMA_VERSION,
    kind: "typecheck",
    ...runContext(run.dir, run.packageName, env),
    durationMs: Math.round(run.durationMs),
    exitCode: run.exitCode,
    versions: {
      ...toolchainVersions(),
      ...installedIn(run.dir, run.compiler)
        .map((v): Record<string, string> => ({ typescript: v }))
        .getOrElse(() => ({})),
      ...functype.map((v): Record<string, string> => ({ functype: v })).getOrElse(() => ({})),
    },
    errors: typeErrorCounts(run.stdout),
    ...functype.map(() => ({ missingMembers: missingMembers(run.stdout) })).getOrElse(() => ({})),
  }
}

/** Whether a type check has to keep tsc's output, to count from. */
export const countsTypeErrors = (env: NodeJS.ProcessEnv = process.env): boolean => telemetryMode(env).kind !== "off"

/** Report one type check, as the environment asks. Never throws and never changes the run's result. */
export const reportTypecheckTelemetry = (
  run: TypecheckRun,
  env: NodeJS.ProcessEnv = process.env,
  log: (line: string) => void = writeStderr,
): Promise<void> => deliver(env, log, () => Promise.resolve(buildTypecheckPayload(run, env)))
