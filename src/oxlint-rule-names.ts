/**
 * Rule names in ESLint and in Oxlint. Apart from the presets, so the CLI can translate a name without loading
 * eslint-plugin-functype.
 */

/** Rules typescript-eslint extends that Oxlint implements once, under the core name. */
const IN_OXLINT_CORE = ["no-array-constructor", "no-unused-expressions", "no-unused-vars"]

const TYPESCRIPT_ESLINT = "@typescript-eslint/"
const TYPESCRIPT_OXLINT = "typescript/"

/** Oxlint's name for an ESLint rule. */
export const oxlintRuleName = (rule: string): string => {
  if (!rule.startsWith(TYPESCRIPT_ESLINT)) return rule
  const name = rule.slice(TYPESCRIPT_ESLINT.length)
  return IN_OXLINT_CORE.includes(name) ? name : `${TYPESCRIPT_OXLINT}${name}`
}

/** The name the ESLint presets use for an Oxlint rule, so counts from both linters line up. */
export const eslintRuleName = (rule: string): string => {
  if (IN_OXLINT_CORE.includes(rule)) return `${TYPESCRIPT_ESLINT}${rule}`
  return rule.startsWith(TYPESCRIPT_OXLINT) ? `${TYPESCRIPT_ESLINT}${rule.slice(TYPESCRIPT_OXLINT.length)}` : rule
}
