import { readFileSync } from "node:fs"

import functypeConfig from "eslint-config-functype"
import { defineConfig } from "tsdown"

const importSortLicense = readFileSync("node_modules/eslint-plugin-simple-import-sort/LICENSE", "utf-8").trim()

export default defineConfig([
  // Config files (no shebang). Consumers import these from their own
  // tsdown/vite/vitest config files, so they ship declarations: without them
  // an IDE type-checking `import { tsdown } from "ts-builds/tsdown"` reports
  // TS7016 / TS2307. test/package-exports.spec.ts checks they exist.
  {
    entry: [
      "src/tsdown.config.base.ts",
      "src/vitest.config.base.ts",
      "src/vite.config.base.ts",
      "src/architecture.ts",
      "src/eslint-boundaries.ts",
      "src/depcruise.ts",
      "src/oxlint.config.base.ts",
      "src/oxlint.config.fp.ts",
      "src/oxlint.config.functype.ts",
    ],
    format: ["esm"],
    dts: true,
    clean: true,
    outDir: "dist",
    sourcemap: false,
    minify: false,
    target: "es2022",
    tsconfig: "tsconfig.json",
    outputOptions: {
      entryFileNames: "[name].js",
    },
  },
  // The import-sort plugin the Oxlint presets load, with the plugin itself inside (see the source file).
  {
    entry: ["src/oxlint-plugin-simple-import-sort.ts"],
    format: ["esm"],
    dts: false,
    outDir: "dist",
    sourcemap: false,
    minify: false,
    target: "es2022",
    tsconfig: "tsconfig.json",
    deps: { alwaysBundle: ["eslint-plugin-simple-import-sort"] },
    // Its license asks for the notice in every copy.
    banner: { js: `/*!\neslint-plugin-simple-import-sort\n\n${importSortLicense}\n*/` },
    outputOptions: {
      entryFileNames: "[name].js",
    },
  },
  // The rules the ESLint presets take from eslint-config-functype, as data (see the source file).
  {
    entry: ["src/eslint-functype-rules.ts"],
    format: ["esm"],
    dts: false,
    outDir: "dist",
    sourcemap: false,
    minify: false,
    target: "es2022",
    tsconfig: "tsconfig.json",
    define: {
      ESLINT_CONFIG_FUNCTYPE: JSON.stringify({
        rules: functypeConfig.configs.recommended.rules,
        testOverrides: functypeConfig.configs.testOverrides,
      }),
    },
    outputOptions: {
      entryFileNames: "[name].js",
    },
  },
  // CLI (with shebang)
  {
    entry: ["src/cli.ts"],
    format: ["esm"],
    dts: false,
    outDir: "dist",
    sourcemap: false,
    minify: false,
    target: "es2022",
    tsconfig: "tsconfig.json",
    outputOptions: {
      entryFileNames: "[name].js",
    },
    banner: {
      js: "#!/usr/bin/env node",
    },
  },
])
