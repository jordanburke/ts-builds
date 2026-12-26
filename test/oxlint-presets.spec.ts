import { execFileSync } from "node:child_process"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { ESLint } from "eslint"
import functypeConfig from "eslint-config-functype"
import { describe, expect, it } from "vitest"

import { base, fp, functype, type OxlintPreset } from "../src/oxlint-presets"
import { eslintRuleName, oxlintRuleName } from "../src/oxlint-rule-names"

/**
 * Each Oxlint preset must turn on what its ESLint twin does. The ESLint side is what ESLint computes for a real
 * path, so a new rule in `@eslint/js`, typescript-eslint or functype fails here until the Oxlint preset has it.
 */
const root = join(__dirname, "..")

/** On in ESLint and deliberately not in Oxlint. */
const NOT_IN_OXLINT = [
  "prettier/prettier", // `format` checks formatting.
  "no-octal", // Oxlint has no such rule. Octal literals don't parse in an ES module.
  "no-dupe-args", // Nor this one. Duplicate parameters don't parse in an ES module.
  "@typescript-eslint/prefer-optional-chain", // Oxlint's is experimental, and reports code a `?.` would change.
]

const LEVELS = ["off", "warn", "error"]
const severity = (setting: unknown): string => {
  const level: unknown = Array.isArray(setting) ? setting[0] : setting
  return typeof level === "number" ? (LEVELS[level] ?? "?") : String(level)
}

/** The few globs the presets use, matched as Oxlint does. */
const matches = (glob: string, file: string): boolean => {
  const source = glob
    .replaceAll(".", "\\.")
    .replace(/\{([^}]+)\}/g, (_, names: string) => `(${names.replaceAll(",", "|")})`)
    .replaceAll("**/", "§")
    .replaceAll("**", ".*")
    .replaceAll("*", "[^/]*")
    .replaceAll("§", "(.*/)?")
  return new RegExp(`^${source}$`).test(file)
}

const oxlintRules = (preset: OxlintPreset, file: string): Record<string, unknown> =>
  preset.overrides
    .filter(({ files }) => files.some((glob) => matches(glob, file)))
    .reduce<Record<string, unknown>>((rules, override) => ({ ...rules, ...override.rules }), preset.rules)

const levels = (rules: Readonly<Record<string, unknown>>): Record<string, string> =>
  Object.fromEntries(
    Object.entries(rules)
      .map(([rule, setting]): [string, string] => [rule, severity(setting)])
      .filter(([, level]) => level !== "off")
      .toSorted(([a], [b]) => (a < b ? -1 : 1)),
  )

const eslintLevels = async (config: string, file: string): Promise<Record<string, string>> => {
  const eslint = new ESLint({ cwd: root, overrideConfigFile: join(root, config) })
  const { rules } = (await eslint.calculateConfigForFile(join(root, file))) as { rules: Record<string, unknown> }
  const kept = Object.entries(rules).filter(([rule]) => !NOT_IN_OXLINT.includes(rule))
  // typescript-eslint turns a core rule off where it has its own version. Oxlint has one rule for both.
  const extended = kept.filter(([rule, setting]) => rule !== oxlintRuleName(rule) || severity(setting) !== "off")
  return levels(Object.fromEntries(extended.map(([rule, setting]) => [oxlintRuleName(rule), setting])))
}

/** A setting's options, for the rules whose options the functype packages choose. */
const optionsOf = (rules: Readonly<Record<string, unknown>>): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(rules)
      .filter(([, setting]) => Array.isArray(setting) && setting.length > 1 && setting[0] !== "off")
      .filter(([rule]) => rule !== "prettier/prettier")
      .map(([rule, setting]) => [oxlintRuleName(rule), (setting as ReadonlyArray<unknown>).slice(1)]),
  )

it("sets the same options as eslint-config-functype", () => {
  expect(optionsOf(fp.rules)).toEqual(optionsOf(functypeConfig.configs.recommended.rules as Record<string, unknown>))
})

it("sets the same options as eslint.config.functype.js for unbound-method", async () => {
  const eslint = new ESLint({ cwd: root, overrideConfigFile: join(root, "eslint.config.functype.js") })
  const { rules } = (await eslint.calculateConfigForFile(join(root, "src/a.ts"))) as { rules: Record<string, unknown> }
  const [, options] = rules["@typescript-eslint/unbound-method"] as ReadonlyArray<unknown>
  expect(functype.rules["typescript/unbound-method"]).toEqual(["error", options])
})

it("checks types in the presets that have type-aware rules", () => {
  expect([base, fp, functype].map(({ options }) => options.typeAware)).toEqual([false, true, true])
})

it("loads no part of ESLint, which throws when pnpm gives typescript-eslint a project's TypeScript 7", () => {
  const script = `
    import { registerHooks } from "node:module"
    const urls = []
    registerHooks({ load: (url, context, next) => (urls.push(url), next(url, context)) })
    await import(${JSON.stringify(pathToFileURL(join(root, "dist", "oxlint.config.functype.js")).href)})
    console.log(JSON.stringify(urls))`
  const output = execFileSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf-8" })
  const loaded = JSON.parse(output) as string[]
  expect(loaded.some((url) => url.includes("eslint-plugin-functype"))).toBe(true)
  expect(loaded.filter((url) => /typescript-eslint|node_modules\/(eslint|typescript)\//.test(url))).toEqual([])
})

describe.each([
  ["eslint.config.base.js", base],
  ["eslint.config.fp.js", fp],
  ["eslint.config.functype.js", functype],
])("the Oxlint twin of %s", (config, preset) => {
  it.each(["src/a.ts", "src/a.tsx", "src/a.js", "test/a.spec.ts", "src/a.test.ts", "tests/a.ts", "src/__tests__/a.ts"])(
    "turns on the same rules at the same severity for %s",
    async (file) => {
      expect(levels(oxlintRules(preset, file))).toEqual(await eslintLevels(config, file))
    },
  )
})

it("gives every typescript-eslint rule its ESLint name back", () => {
  const names = ["@typescript-eslint/no-explicit-any", "@typescript-eslint/no-unused-vars", "functype/no-let", "no-var"]
  expect(names.map(oxlintRuleName)).toEqual([
    "typescript/no-explicit-any",
    "no-unused-vars",
    "functype/no-let",
    "no-var",
  ])
  expect(names.map(oxlintRuleName).map(eslintRuleName)).toEqual(names)
})
