export const bundledPackages = [
  "@vitest/coverage-v8",
  "@vitest/ui",
  "oxfmt",
  "oxlint",
  "oxlint-tsgolint",
  "ts-node",
  "typescript",
  "vitest",
] as const

export type BundledPackage = (typeof bundledPackages)[number]

export function showHelp(): void {
  console.log(`
ts-builds - Shared TypeScript build tooling

USAGE:
  npx ts-builds [command]

SETUP COMMANDS:
  init      Initialize project: pnpm-workspace.yaml hoist patterns, functype oxlint.config.ts (default)
  config    Create ts-builds.config.json (use --force to overwrite)
  info      Show bundled packages you don't need to install
  cleanup   Remove redundant dependencies from package.json
  help      Show this help message

SCRIPT COMMANDS:
  validate      Run full validation chain (configurable)
  ci            Check-only validate for CI: format and lint check, never write
  format        Format code with oxfmt (or Prettier: format.tool)
  format:check  Check formatting without writing
  lint          Lint and fix with Oxlint (or ESLint: lint.tool)
  lint:check    Check lint without fixing
  lint:summary  Aggregate per-package lint totals (monorepo) [dir]
  typecheck     Run TypeScript type checking (tsc --noEmit)
  test          Run tests once (vitest run)
  test:watch    Run tests in watch mode
  test:coverage Run tests with coverage
  test:ui       Launch Vitest UI
  build         Production build (tsdown or vite build, based on buildMode)
  build:watch   Watch mode build
  dev           Development mode (tsdown --watch or vite dev server)
  preview       Preview production build (vite preview)

ANALYSIS COMMANDS:
  size          Report bundle sizes (use --save to update baseline)
  doctor        Check package health, functype lint setup + pnpm 11 readiness (--fix migrates to pnpm-workspace.yaml)
  depcruise     Check architecture purity and import cycles (preview) [architecture file]
  changelog     Generate changelog from conventional commits

CONFIGURATION:
  Create ts-builds.config.json in your project root:

  Basic:
  {
    "srcDir": "./src",
    "lint": { "maxWarnings": 0 },
    "validateChain": ["format", "lint", "typecheck", "test", "build"]
  }

  For SPAs/React apps using Vite:
  {
    "srcDir": "./src",
    "buildMode": "vite"
  }

  To keep ESLint and Prettier, which you install yourself:
  {
    "srcDir": "./src",
    "lint": { "tool": "eslint" },
    "format": { "tool": "prettier" }
  }

  With your own ESLint, on any major:
  {
    "srcDir": "./src",
    "lint": {
      "useProjectEslint": true
    }
  }

  Advanced (custom commands and chains within a package):
  {
    "srcDir": "./src",
    "commands": {
      "docs:validate": "pnpm docs:build && pnpm docs:check"
    },
    "chains": {
      "validate": ["format", "lint", "compile", "test", "docs:validate", "build"]
    }
  }

  For cross-package orchestration in a monorepo, use Turbo, nx, or
  \`pnpm -r\` rather than ts-builds chains with cwd-escaping commands.

USAGE IN PACKAGE.JSON:
  {
    "scripts": {
      "validate": "ts-builds validate",
      "validate:core": "ts-builds validate:core",
      "format": "ts-builds format",
      "lint": "ts-builds lint",
      "test": "ts-builds test",
      "build": "ts-builds build"
    }
  }

EXAMPLES:
  npx ts-builds validate       # Run default validation chain
  npx ts-builds validate:core  # Run named chain
  npx ts-builds lint           # Run single command
`)
}

export function showInfo(): void {
  console.log(`
ts-builds bundles these packages:

You DON'T need to install:
${bundledPackages.map((pkg) => `  - ${pkg}`).join("\n")}

You ONLY need to install:
  - ts-builds (this package)
  - tsdown (peer dependency, for library builds - optional)
  - vite (peer dependency, for SPA builds - optional)

Example minimal package.json for libraries:
{
  "devDependencies": {
    "ts-builds": "^3.0.0",
    "tsdown": "^0.19.0"
  }
}

Example minimal package.json for SPAs/React apps:
{
  "devDependencies": {
    "ts-builds": "^3.0.0",
    "vite": "^7.0.0"
  }
}
`)
}
