import { existsSync, readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"

import { type Option, Try } from "functype"

import { targetDir } from "./config"
import { packageJsonOf, runScript } from "./oxc"
import { captureCommand, runCommand } from "./process"

type PackageJson = {
  readonly bin?: Readonly<Record<string, string>>
  readonly dependencies?: Readonly<Record<string, string>>
  readonly devDependencies?: Readonly<Record<string, string>>
  readonly peerDependencies?: Readonly<Record<string, string>>
}

const readPackageJson = (path: string): PackageJson =>
  Try(() => JSON.parse(readFileSync(path, "utf-8")) as PackageJson).getOrElse(() => ({}))

const listed = (pkg: PackageJson): object => ({ ...pkg.dependencies, ...pkg.devDependencies })

/** Whether the project, or a workspace root above it, lists `name` itself, going by `names`. */
export function declaresPackage(
  name: string,
  dir: string = targetDir,
  names: (pkg: PackageJson) => object = (pkg) => ({ ...listed(pkg), ...pkg.peerDependencies }),
): boolean {
  const path = join(dir, "package.json")
  if (existsSync(path) && name in names(readPackageJson(path))) return true
  const parent = dirname(dir)
  return parent !== dir && declaresPackage(name, parent, names)
}

/** Whether the project, or a workspace root above it, lists `@typescript/native` itself. A peer range doesn't count. */
export const declaresNativeTypeScript = (dir: string = targetDir): boolean =>
  declaresPackage("@typescript/native", dir, listed)

/** The `tsc` of the project's `typescript`, or of the one ts-builds brings when the project has none. */
export const typescriptCompiler = (dir: string = targetDir): Option<string> =>
  packageJsonOf("typescript", dir).map((path) => resolve(dirname(path), readPackageJson(path).bin?.tsc ?? "bin/tsc"))

/**
 * Runs the project's TypeScript. ts-builds also brings TypeScript 7.1, for the linter, and npm links that one's `tsc`
 * over the project's own, even over a version the project pins. So `tsc` is only looked up by name for a project that
 * lists `@typescript/native` itself, which is how it asks for 7.1.
 */
export async function runTsc(args: ReadonlyArray<string>): Promise<number> {
  if (declaresNativeTypeScript()) return runCommand("tsc", args)
  return typescriptCompiler().fold(
    () => runCommand("tsc", args),
    async (script) => (await runScript(script, args, false)).code,
  )
}

/**
 * tsc only colors its output for a terminal, and a captured one has none, so this asks for the colors it would have
 * used. Unlike `--pretty`, it leaves a tsconfig's own `pretty` in charge. `NO_COLOR` wins: TypeScript 7.1 would let
 * `FORCE_COLOR` beat it.
 */
const colorsAsPrinted = (): NodeJS.ProcessEnv =>
  process.stdout.isTTY && !process.env.NO_COLOR && process.env.FORCE_COLOR === undefined ? { FORCE_COLOR: "1" } : {}

/** `runTsc`, with its stdout returned instead of printed. */
export function captureTsc(args: ReadonlyArray<string>): Promise<{ readonly code: number; readonly stdout: string }> {
  if (declaresNativeTypeScript()) return captureCommand("tsc", args, colorsAsPrinted())
  return typescriptCompiler().fold(
    () => captureCommand("tsc", args, colorsAsPrinted()),
    (script) => runScript(script, args, true, colorsAsPrinted()),
  )
}
