import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join, relative } from "node:path"

import type { Option } from "functype"
import { Try } from "functype"

import type { TsBuildsConfig } from "../config"
import { cwdEscapesPackageRoot, loadConfig, targetDir } from "../config"
import {
  ESLINT_INSTALL,
  eslintConfigImports,
  linterFor,
  type LinterSetup,
  nearestEslintConfig,
  OXLINT_BASE_PRESET,
} from "../eslint-preset"
import type { DependencyFields } from "../functype-checks"
import { functypeDeclarations, usesBasePresetOnly } from "../functype-checks"
import { findWorkspaceRoot } from "../pnpm11"

// The tools ts-builds brings, so package scripts, git hooks and editors can run them directly. ESLint and
// Prettier aren't here: a project that uses them installs them itself.
const hoistPatterns: ReadonlyArray<string> = ["*oxlint*", "oxfmt", "*vitest*", "typescript"]

function renderHoistBlock(): string {
  return `publicHoistPattern:\n${hoistPatterns.map((p) => `  - "${p}"`).join("\n")}\n`
}

export function ensureWorkspaceHoistPatterns(): void {
  const wsPath = join(targetDir, "pnpm-workspace.yaml")
  const existing = existsSync(wsPath) ? readFileSync(wsPath, "utf-8") : ""

  if (/^publicHoistPattern:/m.test(existing)) {
    return
  }

  const separator = existing.length > 0 && !existing.endsWith("\n") ? "\n" : ""
  const newContent = existing + separator + renderHoistBlock()

  writeFileSync(wsPath, newContent)
  console.log(`✓ Updated pnpm-workspace.yaml with publicHoistPattern (${hoistPatterns.length} patterns)`)
}

/** The project's own lint config: in this directory, or above it up to the workspace root. */
function projectLintConfig(linter: LinterSetup): Option<string> {
  const root = findWorkspaceRoot(targetDir).getOrElse(() => targetDir)
  return linter.nearestConfig(targetDir).filter((path) => !cwdEscapesPackageRoot(path, root))
}

function declaresFunctype(): boolean {
  return Try(() => JSON.parse(readFileSync(join(targetDir, "package.json"), "utf-8")) as DependencyFields)
    .map((pkg) => functypeDeclarations(pkg).size > 0)
    .getOrElse(() => false)
}

/** Writes a functype lint config when the project has none, for the linter `lint.tool` names. Never edits an existing one. */
function ensureLintConfig(linter: LinterSetup, existing: Option<string>): Promise<void> {
  return existing.fold(
    () => {
      writeFileSync(join(targetDir, linter.configFile), linter.configSource)
      console.log(`✓ Created ${linter.configFile} with the ${linter.functype} preset`)
      if (linter.base === OXLINT_BASE_PRESET) {
        nearestEslintConfig(targetDir).forEach((path) => {
          console.log(
            `! ${relative(targetDir, path)} is no longer read. Move its own rules to ${linter.configFile} and delete it,`,
          )
          console.log(`  or keep ESLint: set "lint": { "tool": "eslint" } and run '${ESLINT_INSTALL}'`)
        })
      }
      if (!declaresFunctype()) {
        console.log(`  Its rules expect functype: run 'pnpm add functype', or import ${linter.base} to opt out`)
      }
      if (!existsSync(join(targetDir, "tsconfig.json"))) {
        console.log("  Its type-aware rules need a tsconfig.json that includes every linted file")
      }
      return Promise.resolve()
    },
    async (path) => {
      const name = relative(targetDir, path)
      if (declaresFunctype() && usesBasePresetOnly(await eslintConfigImports(path), linter)) {
        console.log(`! ${name} uses ${linter.base}, which has no functype rules, but package.json declares functype.`)
        console.log(`  Left unchanged. Import "${linter.functype}" there to enforce functype.`)
      }
    },
  )
}

export async function init(): Promise<void> {
  console.log("Initializing ts-builds...")

  // Found before the hoist step, which can create a pnpm-workspace.yaml here and move the workspace root.
  const linter = linterFor(loadConfig().lint.tool)
  const lintConfig = projectLintConfig(linter)
  ensureWorkspaceHoistPatterns()
  await ensureLintConfig(linter, lintConfig)

  console.log("\nDone! Your project is configured to hoist the CLI tools ts-builds brings.")
  console.log("\nNext steps:")
  console.log("  - Run 'npx ts-builds config' to create a config file")
  console.log("  - Run 'npx ts-builds info' to see bundled packages")
  console.log("  - Run 'npx ts-builds cleanup' to remove redundant deps")
}

export function createConfig(force = false): void {
  const configPath = join(targetDir, "ts-builds.config.json")

  if (existsSync(configPath) && !force) {
    console.log("ts-builds.config.json already exists.")
    console.log("Use 'ts-builds config --force' to overwrite.")
    return
  }

  const defaultConfig: TsBuildsConfig = {
    srcDir: "./src",
    lint: { maxWarnings: 0 },
    validateChain: ["format", "lint", "typecheck", "test", "build"],
  }

  writeFileSync(configPath, `${JSON.stringify(defaultConfig, null, 2)}\n`)
  console.log("✓ Created ts-builds.config.json")
  console.log(`
Configuration options:
  srcDir         Source directory for linting (default: "./src")
  testDir        Test directory (default: "./test"); linted with lint.includeTests
  buildMode      "tsdown" (default, libraries) or "vite" (SPAs/React apps)
  lint           Lint settings: { "maxWarnings": 0, "includeTests": true }
                 { "tool": "eslint" } lints with ESLint instead of Oxlint; you install it yourself
  format         { "tool": "prettier" } formats with Prettier instead of oxfmt; you install it yourself
  validateChain  Commands to run for validate (default shown above)
  commands       Custom commands: { "name": "shell command" }
  chains         Named chains: { "validate:fast": ["format", "lint"] }

Example with your own ESLint:
{
  "srcDir": "./src",
  "lint": {
    "useProjectEslint": true
  }
}

Example with custom commands:
{
  "srcDir": "./src",
  "commands": {
    "docs": "pnpm docs:build"
  },
  "chains": {
    "validate": ["format", "lint", "test", "build"],
    "validate:full": ["format", "lint", "typecheck", "test", "docs", "build"]
  }
}

For cross-package orchestration in a monorepo, use Turbo, nx, or
\`pnpm -r\` rather than ts-builds chains with cwd-escaping commands.
`)
}
