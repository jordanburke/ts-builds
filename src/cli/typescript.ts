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
}

const readPackageJson = (path: string): PackageJson =>
  Try(() => JSON.parse(readFileSync(path, "utf-8")) as PackageJson).getOrElse(() => ({}))

/** Whether the project, or a workspace root above it, lists `@typescript/native` itself. */
export function declaresNativeTypeScript(dir: string = targetDir): boolean {
  const path = join(dir, "package.json")
  const { dependencies, devDependencies } = existsSync(path) ? readPackageJson(path) : {}
  if ("@typescript/native" in { ...dependencies, ...devDependencies }) return true
  const parent = dirname(dir)
  return parent !== dir && declaresNativeTypeScript(parent)
}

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

/** `runTsc`, with its stdout returned instead of printed. */
export function captureTsc(args: ReadonlyArray<string>): Promise<{ readonly code: number; readonly stdout: string }> {
  if (declaresNativeTypeScript()) return captureCommand("tsc", args)
  return typescriptCompiler().fold(
    () => captureCommand("tsc", args),
    (script) => runScript(script, args, true),
  )
}
