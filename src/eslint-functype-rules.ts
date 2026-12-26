import type { Linter } from "eslint"

/** The rules of eslint-config-functype that ts-builds' ESLint presets use. `tsdown.config.ts` puts them here. */
declare const ESLINT_CONFIG_FUNCTYPE: {
  readonly rules: Linter.RulesRecord
  readonly testOverrides: {
    readonly name: string
    readonly files: ReadonlyArray<string>
    readonly rules: Linter.RulesRecord
  }
}

/**
 * Copied in at build time, not imported by the presets. The package needs ESLint 10 and typescript-eslint 8, and npm
 * refuses to install ts-builds beside older ones when it is a peer, even an optional one.
 */
export default ESLINT_CONFIG_FUNCTYPE
