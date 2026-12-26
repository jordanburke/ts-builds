import { execFile, spawn } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, join, resolve } from "node:path"
import { promisify, styleText } from "node:util"

import type { ESLint } from "eslint"
import { type Either, Left, Option, Right, Try } from "functype"

import { eslintRuleName } from "../oxlint-rule-names"
import { targetDir } from "./config"

export type OxcTool = "oxlint" | "oxfmt"

const CONFIG_FILES: Readonly<Record<OxcTool, ReadonlyArray<string>>> = {
  oxlint: [".oxlintrc.json", ".oxlintrc.jsonc", "oxlint.config.ts", "oxlint.config.mts"],
  oxfmt: [".oxfmtrc.json", ".oxfmtrc.jsonc", "oxfmt.config.ts", "oxfmt.config.mts"],
}

/** The config the tool uses for `dir`: the nearest one, looking up from `dir`. */
export function nearestOxcConfig(tool: OxcTool, dir: string = targetDir): Option<string> {
  const found = CONFIG_FILES[tool].map((name) => join(dir, name)).find((path) => existsSync(path))
  const parent = dirname(dir)
  return found === undefined && parent !== dir ? nearestOxcConfig(tool, parent) : Option(found)
}

const resolveFrom = (base: string, id: string): Option<string> => Try(() => createRequire(base).resolve(id)).toOption()

/** A package's `package.json`: the project's own copy when it has one, or else the one installed with ts-builds. */
export const packageJsonOf = (name: string, dir: string = targetDir): Option<string> =>
  resolveFrom(join(dir, "package.json"), `${name}/package.json`).orElse(() =>
    resolveFrom(import.meta.url, `${name}/package.json`),
  )

export type InstalledTool = { readonly script: string; readonly version: string }

/** The tool's own script. Run with Node, it needs no shell and no `.bin` shim. */
export function installedOxcTool(tool: OxcTool, dir: string = targetDir): Option<InstalledTool> {
  return packageJsonOf(tool, dir).map((path) => {
    const pkg = JSON.parse(readFileSync(path, "utf-8")) as { version: string; bin: Record<string, string> }
    return { script: resolve(dirname(path), pkg.bin[tool] ?? `bin/${tool}`), version: pkg.version }
  })
}

/** Only a broken install gets here, because ts-builds depends on both. */
export const notInstalled = (tool: OxcTool): string => `✗ ${tool} is missing. Install your dependencies again.`

/**
 * What Oxlint needs to find the program that runs its typed rules. By itself it only looks in the project's own
 * `node_modules/.bin`, where pnpm doesn't put the copy ts-builds brings.
 */
export function oxlintEnv(dir: string = targetDir): NodeJS.ProcessEnv {
  if (process.env.OXLINT_TSGOLINT_PATH) return {}
  const program = `tsgolint${process.platform === "win32" ? ".exe" : ""}`
  return packageJsonOf("oxlint-tsgolint", dir)
    .flatMap((path) => resolveFrom(path, `@oxlint-tsgolint/${process.platform}-${process.arch}/${program}`))
    .fold(
      () => ({}),
      (path) => ({ OXLINT_TSGOLINT_PATH: path }),
    )
}

type Finished = { readonly code: number; readonly stdout: string }

/** Runs a tool's script with Node. With `capture`, its stdout is returned instead of printed. */
export function runScript(
  script: string,
  args: ReadonlyArray<string>,
  capture: boolean,
  env: NodeJS.ProcessEnv = {},
): Promise<Finished> {
  return new Promise((done) => {
    const child = spawn(process.execPath, [script, ...args], {
      cwd: targetDir,
      env: { ...process.env, ...env },
      stdio: ["ignore", capture ? "pipe" : "inherit", "inherit"],
    })
    const output: { chunks: ReadonlyArray<Buffer> } = { chunks: [] }
    child.stdout?.on("data", (chunk: Buffer) => {
      output.chunks = [...output.chunks, chunk]
    })
    child.on("close", (code) => done({ code: code ?? 1, stdout: Buffer.concat(output.chunks).toString("utf-8") }))
    child.on("error", (error) => {
      console.error(`Failed to run ${script}: ${error.message}`)
      done({ code: 1, stdout: "" })
    })
  })
}

/**
 * Oxlint's config as it resolves it. Rejects when Oxlint fails or takes over `timeoutMs`. Quiet, because only
 * telemetry reads it.
 */
export async function printOxlintConfig(script: string, timeoutMs: number): Promise<unknown> {
  const { stdout } = await promisify(execFile)(process.execPath, [script, "--print-config"], {
    cwd: targetDir,
    timeout: timeoutMs,
    killSignal: "SIGKILL",
    maxBuffer: 16 * 1024 * 1024,
  })
  return JSON.parse(stdout) as unknown
}

type Diagnostic = {
  readonly message: string
  readonly code?: string
  readonly severity: string
  readonly help?: string
  readonly filename: string
  readonly labels: ReadonlyArray<{ readonly span: { readonly line: number; readonly column: number } }>
}

export type OxlintOutput = { readonly diagnostics: ReadonlyArray<Diagnostic>; readonly number_of_files: number }

/**
 * Oxlint's `-f json` output, or why there is no usable one. It prints plain text when it can't start, such as for
 * a bad config, and reports a run that found no files as a clean one.
 */
export function readOxlintOutput(stdout: string): Either<Error, OxlintOutput> {
  return Try(() => JSON.parse(stdout.slice(Math.max(stdout.indexOf("{"), 0))) as OxlintOutput)
    .toOption()
    .filter((output) => Array.isArray(output.diagnostics))
    .toEither(new Error(stdout.trim() || "✗ Oxlint did not run"))
    .flatMap((output) =>
      output.number_of_files === 0 ? Left(new Error("✗ Oxlint found no files to lint")) : Right(output),
    )
}

/** `typescript(no-explicit-any)` is how Oxlint prints the rule a config calls `typescript/no-explicit-any`. */
const ruleId = (code: string): string => code.replace(/^([^()]+)\((.+)\)$/, "$1/$2").replace(/^eslint\//, "")

/**
 * Oxlint's diagnostics as ESLint results, which the lint report and `lint:summary` read. Oxlint doesn't say what a
 * disable comment silenced or what `--fix` could fix, so those counts stay 0.
 */
export function toEslintResults(output: OxlintOutput, dir: string = targetDir): ReadonlyArray<ESLint.LintResult> {
  return Object.entries(Object.groupBy(output.diagnostics, (diagnostic) => diagnostic.filename)).map(
    ([filename, diagnostics = []]) => {
      const messages = diagnostics
        .map((diagnostic) => ({
          ruleId: diagnostic.code === undefined ? null : ruleId(diagnostic.code),
          severity: diagnostic.severity === "error" ? (2 as const) : (1 as const),
          message: diagnostic.help === undefined ? diagnostic.message : `${diagnostic.message} ${diagnostic.help}`,
          line: diagnostic.labels[0]?.span.line ?? 0,
          column: diagnostic.labels[0]?.span.column ?? 0,
        }))
        .toSorted((a, b) => a.line - b.line || a.column - b.column)
      const errorCount = messages.filter((message) => message.severity === 2).length
      return {
        filePath: resolve(dir, filename),
        messages,
        suppressedMessages: [],
        errorCount,
        fatalErrorCount: 0,
        warningCount: messages.length - errorCount,
        fixableErrorCount: 0,
        fixableWarningCount: 0,
        usedDeprecatedRules: [],
      }
    },
  )
}

/** Results with rules under their ESLint names. Telemetry sends these, so a rule keeps its history across linters. */
export const withEslintRuleNames = (results: ReadonlyArray<ESLint.LintResult>): ReadonlyArray<ESLint.LintResult> =>
  results.map((result) => ({
    ...result,
    messages: result.messages.map((message) => ({
      ...message,
      ruleId: message.ruleId === null ? null : eslintRuleName(message.ruleId),
    })),
  }))

const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? "" : "s"}`

/** Results in the shape of ESLint's stylish output. Empty when there is nothing to report. */
export function formatResults(results: ReadonlyArray<ESLint.LintResult>): string {
  if (results.length === 0) return ""
  const files = results
    .toSorted((a, b) => (a.filePath < b.filePath ? -1 : 1))
    .map((result) => {
      const lines = result.messages.map(({ line, column, severity, message, ruleId: rule }) => {
        const level = severity === 2 ? styleText("red", "error") : styleText("yellow", "warning")
        return `  ${styleText("dim", `${line}:${column}`)}  ${level}  ${message}  ${styleText("dim", rule ?? "")}`
      })
      return [styleText("underline", result.filePath), ...lines].join("\n")
    })
  const errors = results.reduce((sum, result) => sum + result.errorCount, 0)
  const warnings = results.reduce((sum, result) => sum + result.warningCount, 0)
  const total = `✖ ${plural(errors + warnings, "problem")} (${plural(errors, "error")}, ${plural(warnings, "warning")})`
  return `\n${files.join("\n\n")}\n\n${styleText(errors > 0 ? "red" : "yellow", total)}\n\n`
}
