import { createRequire } from "node:module"

import functypePlugin from "eslint-plugin-functype"

/* eslint-disable functype/prefer-list -- Oxlint's own config type takes mutable arrays, and a readonly one isn't assignable to it. */
type Severity = "off" | "warn" | "error"
type RuleSetting = Severity | [Severity, ...unknown[]]
type Rules = Record<string, RuleSetting>
type Override = { files: string[]; rules: Rules }

/** The part of Oxlint's config these presets set. Assignable to `OxlintConfig` from `oxlint`. */
export type OxlintPreset = {
  plugins: ("typescript" | "unicorn")[]
  jsPlugins: { name: string; specifier: string }[]
  categories: { correctness: "off" }
  options: { typeAware: boolean; reportUnusedDisableDirectives: "warn" }
  env: Record<string, boolean>
  ignorePatterns: string[]
  rules: Rules
  overrides: Override[]
}

/* eslint-enable functype/prefer-list */

/**
 * The Oxlint twins of `eslint.config.{base,fp,functype}.js`. eslint-plugin-functype's rules are read from the
 * plugin, so they follow its releases by themselves. The rest are listed here, because every package that has
 * them loads typescript-eslint. That costs more than the lint, and it throws when pnpm hands it the TypeScript 7
 * an Oxlint project installs. `test/oxlint-presets.spec.ts` compares every preset with its ESLint twin and fails
 * when they differ.
 */

/** `@eslint/js` and typescript-eslint `recommended`, as they apply to a TypeScript file. */
const RECOMMENDED = [
  "for-direction",
  "no-array-constructor",
  "no-async-promise-executor",
  "no-case-declarations",
  "no-compare-neg-zero",
  "no-cond-assign",
  "no-constant-binary-expression",
  "no-constant-condition",
  "no-control-regex",
  "no-debugger",
  "no-delete-var",
  "no-dupe-else-if",
  "no-duplicate-case",
  "no-empty",
  "no-empty-character-class",
  "no-empty-pattern",
  "no-empty-static-block",
  "no-ex-assign",
  "no-extra-boolean-cast",
  "no-fallthrough",
  "no-global-assign",
  "no-invalid-regexp",
  "no-irregular-whitespace",
  "no-loss-of-precision",
  "no-misleading-character-class",
  "no-nonoctal-decimal-escape",
  "no-prototype-builtins",
  "no-regex-spaces",
  "no-self-assign",
  "no-shadow-restricted-names",
  "no-sparse-arrays",
  "no-unassigned-vars",
  "no-unsafe-finally",
  "no-unsafe-optional-chaining",
  "no-unused-expressions",
  "no-unused-labels",
  "no-unused-private-class-members",
  "no-useless-assignment",
  "no-useless-backreference",
  "no-useless-catch",
  "no-useless-escape",
  "preserve-caught-error",
  "require-yield",
  "use-isnan",
  "valid-typeof",
  "typescript/ban-ts-comment",
  "typescript/no-duplicate-enum-values",
  "typescript/no-empty-object-type",
  "typescript/no-explicit-any",
  "typescript/no-extra-non-null-assertion",
  "typescript/no-misused-new",
  "typescript/no-namespace",
  "typescript/no-non-null-asserted-optional-chain",
  "typescript/no-require-imports",
  "typescript/no-this-alias",
  "typescript/no-unnecessary-type-constraint",
  "typescript/no-unsafe-declaration-merging",
  "typescript/no-unsafe-function-type",
  "typescript/no-wrapper-object-types",
  "typescript/prefer-as-const",
  "typescript/prefer-namespace-keyword",
  "typescript/triple-slash-reference",
]

/** Added for TypeScript files, where typescript-eslint knows the target supports them. */
const TYPESCRIPT_ONLY = ["no-var", "prefer-const", "prefer-rest-params", "prefer-spread"]

/** Added for JavaScript files. In TypeScript, the compiler reports these. */
const JAVASCRIPT_ONLY = [
  "constructor-super",
  "getter-return",
  "no-class-assign",
  "no-const-assign",
  "no-dupe-class-members",
  "no-dupe-keys",
  "no-func-assign",
  "no-import-assign",
  "no-new-native-nonconstructor",
  "no-obj-calls",
  "no-redeclare",
  "no-setter-return",
  "no-this-before-super",
  "no-undef",
  "no-unreachable",
  "no-unsafe-negation",
  "no-with",
]

/** eslint-config-functype `recommended`, beyond the rules above. */
const STRICT: Rules = {
  "no-throw-literal": "error",
  "object-shorthand": "error",
  "prefer-template": "error",
  "prefer-destructuring": ["error", { array: false, object: true }],
  "no-unused-vars": [
    "error",
    {
      argsIgnorePattern: "^_",
      varsIgnorePattern: "^(_|[A-Z]$)",
      caughtErrors: "all",
      caughtErrorsIgnorePattern: "^_",
      destructuredArrayIgnorePattern: "^_",
      ignoreRestSiblings: true,
      args: "after-used",
    },
  ],
  "no-unused-expressions": ["error", { allowShortCircuit: true, allowTernary: true }],
  "no-var": "error",
  "prefer-const": "error",
  "typescript/consistent-type-imports": "error",
  "typescript/no-floating-promises": "error",
  "typescript/await-thenable": "error",
  "typescript/no-misused-promises": "error",
  "typescript/require-await": "error",
  "typescript/prefer-nullish-coalescing": "error",
  "typescript/prefer-optional-chain": "error",
  "typescript/no-unnecessary-condition": "warn",
  "typescript/strict-boolean-expressions": [
    "warn",
    {
      allowString: true,
      allowNumber: true,
      allowNullableObject: true,
      allowNullableBoolean: true,
      allowNullableString: true,
      allowNullableNumber: true,
      allowAny: true,
    },
  ],
}

/** eslint-config-functype's `test-overrides`. */
const TEST_FILES = ["**/*.{test,spec}.{ts,tsx,mts,cts}", "**/test/**", "**/tests/**", "**/__tests__/**"]

const TYPESCRIPT_FILES = ["**/*.ts", "**/*.tsx", "**/*.mts", "**/*.cts"]
const JAVASCRIPT_FILES = ["**/*.js", "**/*.jsx", "**/*.mjs", "**/*.cjs"]

/** Rules typescript-eslint extends that Oxlint implements once, under the core name. */
const IN_OXLINT_CORE = ["no-array-constructor", "no-unused-expressions", "no-unused-vars"]

const TYPESCRIPT_ESLINT = "@typescript-eslint/"

/** Oxlint's name for an ESLint rule. */
export const oxlintRuleName = (rule: string): string => {
  if (!rule.startsWith(TYPESCRIPT_ESLINT)) return rule
  const name = rule.slice(TYPESCRIPT_ESLINT.length)
  return IN_OXLINT_CORE.includes(name) ? name : `typescript/${name}`
}

/** ESLint rules under Oxlint's names. Prettier's is dropped: `format` checks formatting. */
const fromEslint = (rules: Readonly<Record<string, unknown>> | undefined): Rules =>
  Object.fromEntries(
    Object.entries(rules ?? {})
      .filter(([rule]) => rule !== "prettier/prettier")
      .map(([rule, setting]) => [oxlintRuleName(rule), setting as RuleSetting]),
  )

const errors = (rules: ReadonlyArray<string>): Rules => Object.fromEntries(rules.map((rule) => [rule, "error"]))

/** An absolute path, because Oxlint resolves a plugin from the project, which may not have ts-builds' own. */
const plugin = (name: string, specifier: string): { name: string; specifier: string } => ({
  name,
  specifier: createRequire(import.meta.url).resolve(specifier),
})

type EslintOverride = { readonly files?: unknown; readonly rules?: Readonly<Record<string, unknown>> }

const testOverride = (override: EslintOverride): Override => ({
  files: [...(override.files as ReadonlyArray<string>)],
  rules: fromEslint(override.rules),
})

export const base: OxlintPreset = {
  plugins: ["typescript"],
  jsPlugins: [plugin("simple-import-sort", "eslint-plugin-simple-import-sort")],
  // Oxlint turns on its own "correctness" rules by default. Only the rules named here run.
  categories: { correctness: "off" },
  // ESLint warns about these by default.
  options: { typeAware: false, reportUnusedDisableDirectives: "warn" },
  env: { builtin: true, es2020: true, amd: true, browser: true, node: true },
  ignorePatterns: ["**/node_modules", "**/dist-ssr", "**/*.local"],
  rules: { ...errors(RECOMMENDED), "simple-import-sort/imports": "error", "simple-import-sort/exports": "error" },
  overrides: [
    { files: TYPESCRIPT_FILES, rules: errors(TYPESCRIPT_ONLY) },
    { files: JAVASCRIPT_FILES, rules: errors(JAVASCRIPT_ONLY) },
  ],
}

/** The plugin types its presets as `unknown`. */
const functypePresets = functypePlugin.configs as Readonly<Record<"recommended" | "tests", EslintOverride>>

export const fp: OxlintPreset = {
  ...base,
  options: { ...base.options, typeAware: true },
  rules: { ...base.rules, ...STRICT },
  overrides: [
    ...base.overrides,
    {
      files: TEST_FILES,
      rules: { "typescript/require-await": "off", "typescript/no-unnecessary-condition": "off" },
    },
  ],
}

export const functype: OxlintPreset = {
  ...fp,
  jsPlugins: [...fp.jsPlugins, plugin("functype", "eslint-plugin-functype/oxlint")],
  rules: {
    ...fp.rules,
    ...fromEslint(functypePresets.recommended.rules),
    // See eslint.config.functype.js for why this is on, and why tests turn it off.
    "typescript/unbound-method": ["error", { ignoreStatic: true }],
  },
  overrides: [
    ...fp.overrides,
    testOverride(functypePresets.tests),
    { files: TEST_FILES, rules: { "typescript/unbound-method": "off" } },
  ],
}
