import { execFile, spawn } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, join, resolve } from "node:path"
import { promisify, styleText } from "node:util"

import type { ESLint } from "eslint"
import { type Either, Left, Option, Right, Try } from "functype"

import { eslintRuleName } from "../oxlint-rule-names"
import { targetDir } from "./config"

/** What to install for each tool. They aren't bundled: they're large, and only projects that opt in need them. */
export const INSTALL = {
  oxlint: `pnpm add -D oxlint oxlint-tsgolint typescript@^6.0.3 "@typescript/native@npm:typescript@^7.1.2"`,
  oxfmt: "pnpm add -D oxfmt",
} as const

export type OxcTool = keyof typeof INSTALL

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

/** The tool's own script, as installed for the project. Run with Node, it needs no shell and no `.bin` shim. */
export function oxcScript(tool: OxcTool, dir: string = targetDir): Option<string> {
  return Try(() => createRequire(join(dir, "package.json")).resolve(`${tool}/package.json`))
    .toOption()
    .map((path) =>
      resolve(
        dirname(path),
        (JSON.parse(readFileSync(path, "utf-8")) as { bin: Record<string, string> }).bin[tool] ?? `bin/${tool}`,
      ),
    )
}

export const notInstalled = (tool: OxcTool): string =>
  `✗ ${tool} is not installed, and ts-builds.config.json asks for it. Run: ${INSTALL[tool]}`

type Finished = { readonly code: number; readonly stdout: string }

/** Runs a tool's script with Node. With `capture`, its stdout is returned instead of printed. */
export function runScript(script: string, args: ReadonlyArray<string>, capture: boolean): Promise<Finished> {
  return new Promise((done) => {
    const child = spawn(process.execPath, [script, ...args], {
      cwd: targetDir,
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
