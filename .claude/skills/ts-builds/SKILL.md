---
name: ts-builds
description: Guide for creating TypeScript libraries using ts-builds and applying its standards to existing projects. Use when setting up new npm packages, standardizing build scripts, configuring tooling (tsdown, Vitest, ESLint, Prettier, Oxlint, oxfmt), moving a project from ESLint and Prettier to Oxlint and oxfmt, or applying ESM patterns.
---

# ts-builds

## Overview

This skill helps you create professional TypeScript libraries using the **ts-builds** package and apply these standards to existing projects. It provides a modern, production-ready setup with ESM-only output, comprehensive testing, and consistent code quality tooling.

**ts-builds** bundles all tooling (ESLint, Prettier, Vitest, TypeScript) and provides a CLI for running standardized commands across projects.

## When to Use This Skill

Trigger this skill when:

- Creating a new TypeScript library or npm package
- Standardizing build scripts across TypeScript projects
- Setting up ESM-only TypeScript projects
- Configuring modern tooling (tsdown, Vitest, ESLint, Prettier)
- Moving a project to Oxlint and oxfmt, which are faster
- Applying consistent code quality standards
- Publishing packages to npm
- Migrating from older build tools (webpack, rollup, tsc alone)

## Quick Start

### Scenario 1: Creating a New Project

```bash
# Create new project
mkdir my-library && cd my-library
pnpm init

# Install ts-builds (bundles all tooling)
pnpm add functype
pnpm add -D ts-builds tsdown @types/node

# Initialize project
pnpm exec ts-builds init      # Creates pnpm-workspace.yaml and a functype eslint.config.mjs
pnpm exec ts-builds config    # Creates ts-builds.config.json, with lint.maxWarnings 0

# Create source files
mkdir src test
echo 'export const hello = () => "Hello!"' > src/index.ts
echo '{ "extends": "ts-builds/tsconfig", "compilerOptions": { "rootDir": "." }, "include": ["src/**/*", "test/**/*"] }' > tsconfig.json

# Set up package.json scripts (see below)

# Validate everything works (the test step needs at least one test/*.spec.ts)
pnpm exec ts-builds validate
```

### Scenario 2: Applying Standards to Existing Project

```bash
# Install ts-builds
pnpm add -D ts-builds tsdown

# Initialize and configure
npx ts-builds init      # Creates pnpm-workspace.yaml, and eslint.config.mjs if there is no ESLint config
npx ts-builds config    # Creates ts-builds.config.json
npx ts-builds doctor    # Checks the functype lint setup, among others
npx ts-builds cleanup   # Remove redundant dependencies

# Update package.json scripts to use ts-builds CLI (see below)

# Validate
npx ts-builds validate
```

## CLI Reference

### Setup Commands

```bash
npx ts-builds            # Default: runs init
npx ts-builds init       # Create pnpm-workspace.yaml and, if missing, a functype eslint.config.mjs (run first)
npx ts-builds config     # Create ts-builds.config.json
npx ts-builds config --force  # Overwrite existing config (or -f)
npx ts-builds info       # Show bundled packages you don't need to install
npx ts-builds cleanup    # Remove redundant dependencies from package.json
npx ts-builds cleanup --yes   # Auto-confirm removal (or -y)
npx ts-builds help       # Show all commands (or --help, -h)
```

### Script Commands

```bash
npx ts-builds validate       # Run full validation chain (configurable)
npx ts-builds format         # Format with Prettier (--write)
npx ts-builds format:check   # Check formatting only
npx ts-builds lint           # Lint with ESLint (--fix)
npx ts-builds lint:check     # Check lint only
npx ts-builds typecheck      # TypeScript type checking (tsc --noEmit)
npx ts-builds ts-types       # Alias for typecheck
npx ts-builds test           # Run tests once (vitest run)
npx ts-builds test:watch     # Watch mode (vitest)
npx ts-builds test:coverage  # With coverage report (vitest run --coverage)
npx ts-builds test:ui        # Interactive UI (vitest --ui)
npx ts-builds build          # Production build (tsdown or vite, based on buildMode)
npx ts-builds build:watch    # Watch mode build
npx ts-builds dev            # Dev mode (tsdown --watch or vite dev server)
npx ts-builds preview        # Preview production build (vite preview)
```

### Analysis Commands

```bash
npx ts-builds size               # Report bundle sizes (raw + gzip)
npx ts-builds size --save        # Save baseline for delta tracking
npx ts-builds doctor             # Check package health (exports, files, types, functype lint setup)
npx ts-builds changelog          # Generate changelog from conventional commits
npx ts-builds changelog --since v1.0.0 --version 2.0.0  # From specific tag
npx ts-builds changelog --output CHANGELOG.md            # Write to file
```

### Named Chains and Custom Commands

Run custom validation chains or commands defined in config:

```bash
npx ts-builds validate       # Run default validate chain
npx ts-builds validate:core  # Run named chain "validate:core"
npx ts-builds my-custom-cmd  # Run custom command from config
```

## Core Standards

### Package.json Scripts

Add these scripts to delegate all commands to ts-builds:

```json
{
  "scripts": {
    "validate": "ts-builds validate",
    "format": "ts-builds format",
    "format:check": "ts-builds format:check",
    "lint": "ts-builds lint",
    "lint:check": "ts-builds lint:check",
    "typecheck": "ts-builds typecheck",
    "test": "ts-builds test",
    "test:watch": "ts-builds test:watch",
    "build": "ts-builds build",
    "dev": "ts-builds dev",
    "prepublishOnly": "pnpm validate"
  }
}
```

This ensures consistency across all projects using ts-builds.

### Configuration (ts-builds.config.json)

Create `ts-builds.config.json` in your project root to customize behavior:

**Basic configuration:**

```json
{
  "srcDir": "./src",
  "lint": { "maxWarnings": 0 },
  "validateChain": ["format", "lint", "typecheck", "test", "build"]
}
```

**Advanced configuration (monorepos, custom commands):**

```json
{
  "srcDir": "./src",
  "commands": {
    "compile": "tsc",
    "docs:validate": "pnpm docs:build && pnpm docs:check",
    "landing:validate": { "run": "pnpm validate", "cwd": "./landing" }
  },
  "chains": {
    "validate": ["validate:core", "validate:landing"],
    "validate:core": ["format", "lint", "compile", "test", "docs:validate", "build"],
    "validate:landing": ["landing:validate"]
  }
}
```

**Configuration options:**

- `srcDir` - Source directory for linting (default: `./src`)
- `testDir` - Test directory (default: `./test`)
- `buildMode` - Build tool: `"tsdown"` (default, libraries) or `"vite"` (SPAs)
- `lint.useProjectEslint` - Use project's ESLint instead of bundled (default: `false`)
- `lint.tool` / `format.tool` - `"oxlint"` / `"oxfmt"` to use them in place of ESLint / Prettier
- `lint.maxWarnings` - Fail lint past this many warnings (`ts-builds config` writes `0`)
- `validateChain` - Default validate sequence (backward compat)
- `commands` - Custom commands (string or `{ run, cwd }`)
- `chains` - Named command chains (can reference other chains)

**Using Vite for SPAs/React Apps:**

Set `buildMode: "vite"` to use Vite instead of tsdown:

```json
{
  "srcDir": "./src",
  "buildMode": "vite"
}
```

With Vite mode:

- `ts-builds build` → `vite build`
- `ts-builds dev` → `vite` (dev server with HMR)
- `ts-builds preview` → `vite preview`

Requires `vite` as peer dependency instead of `tsdown`.

**Using custom ESLint plugins:**

If your project uses ESLint plugins not bundled with ts-builds (e.g., `eslint-plugin-react-hooks`), set `lint.useProjectEslint: true`:

```json
{
  "srcDir": "./src",
  "lint": {
    "useProjectEslint": true
  }
}
```

This tells ts-builds to use your project's ESLint installation instead of the bundled version, allowing custom plugins to be resolved correctly.

**Named chains usage:**

```bash
npx ts-builds validate       # Run default chain
npx ts-builds validate:core  # Run named chain
npx ts-builds validate:landing  # Run another chain
```

### ESM-Only Format

The template outputs ESM-only (no CommonJS):

**package.json exports:**

```json
{
  "type": "module",
  "main": "./dist/index.js",
  "module": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js",
      "default": "./dist/index.js"
    }
  }
}
```

**Build outputs:**

- `lib/` - Development builds (NODE_ENV !== "production")
- `dist/` - Production builds (NODE_ENV === "production")
- Both directories published to npm

### Build Configuration (tsdown)

Key features:

- Environment-based output (lib/ vs dist/)
- ESM-only format
- TypeScript declarations (.d.ts)
- Source maps in development
- Minification in production
- Watch mode for development

### Testing (Vitest)

Configuration highlights:

- Node.js environment
- v8 coverage provider
- Multiple reporters (text, json, html)
- Hot reload in watch mode
- UI mode available

### Code Quality

**Oxlint and oxfmt** run the same rules and style as the presets below, much faster. They are opt-in, with `lint.tool` and `format.tool` in `ts-builds.config.json`. Projects from `ts-builds-template` use them. See **references/oxlint-oxfmt.md** to move a project.

**ESLint:**

**Use the functype preset** (`ts-builds init` writes this when there is no ESLint config):

```javascript
// eslint.config.mjs
import functypeConfig from "ts-builds/eslint-functype"

export default [...functypeConfig]
```

Pair it with `"lint": { "maxWarnings": 0 }` in `ts-builds.config.json`, which `ts-builds config` writes. The preset is type-aware, so every linted file has to be in a `tsconfig.json`. `ts-builds/eslint` is the base with no functype rules: use it only to opt out, in a project that doesn't use functype. `ts-builds doctor` fails when `functype` is a dependency and the config imports only `ts-builds/eslint`, or when the installed ts-builds targets another functype major (ts-builds 5 for functype 2, 4.8 for functype 1).

What the presets are built on:

- Native flat config (eslint.config.js) with ESLint 10
- TypeScript support via unified `typescript-eslint` package
- Prettier integration via `eslint-plugin-prettier/recommended`
- Import sorting with simple-import-sort

**Prettier:**

- No semicolons
- Trailing commas
- Double quotes
- 120 character width
- 2 space tabs

**TypeScript:**

- Strict mode enabled
- Pragmatic exceptions:
  - `noImplicitAny: false`
  - `strictPropertyInitialization: false`
- ESNext target
- Declaration files only (tsdown handles transpilation)

## pnpm 11 Defaults

Projects using ts-builds are pinned to pnpm 11 via the `packageManager` field. Settings live in `pnpm-workspace.yaml`, NOT `.npmrc` (auth/registry only under pnpm 11) or the `package.json` `pnpm` field (no longer read by pnpm 11).

**Settings relocated to `pnpm-workspace.yaml`:** `publicHoistPattern`, `overrides`, `peerDependencyRules`, `minimumReleaseAgeExclude`, `allowBuilds`.

### Supply-chain protections (intentionally left ON)

pnpm 11 enables supply-chain protection by default. Do not disable these globally — approve specific packages instead.

- **`minimumReleaseAge`** (default: 1440, i.e. 1 day) — pnpm refuses dependency versions published less than 24h ago. CI installs from the committed `pnpm-lock.yaml`, so pinned versions are unaffected; this only bites a fresh `pnpm add` or a lockfile re-resolution of a just-published package. One-off override: `pnpm install --config.minimumReleaseAge=0`. When a dep's semver range has no aged-enough version (e.g. `@types/node@^24.13.1`), add a pinned `minimumReleaseAgeExclude` entry — do not downgrade.
- **`strictDepBuilds: true`** — installs fail hard (`ERR_PNPM_IGNORED_BUILDS`) on un-approved dependency build scripts. pnpm 10 only warned; pnpm 11 errors.
- **`blockExoticSubdeps: true`** — blocks exotic sub-dependency resolutions.

### `allowBuilds` (replaces legacy build-allow family)

`allowBuilds` (added in pnpm v10.26.0) replaces the entire legacy family: `onlyBuiltDependencies`, `onlyBuiltDependenciesFile`, `neverBuiltDependencies`, `ignoredBuiltDependencies`, and `ignoreDepScripts`. It is a map of package matcher → boolean in `pnpm-workspace.yaml`.

```yaml
# pnpm-workspace.yaml
allowBuilds:
  esbuild: false # correct default — binary ships via @esbuild/<platform> optional deps
  some-native-pkg: true # approve a package that genuinely needs its build script
```

Use `allowBuilds.<pkg>: true` to approve a package's build script; `false` to explicitly decline. `esbuild: false` is correct and is the ts-builds default — esbuild's build script is NOT needed because its binary ships via `@esbuild/<platform>` optional dependencies.

### Doctor and migration

`ts-builds doctor` reports pnpm 11 readiness: it flags `public-hoist-pattern[]` lines in `.npmrc` and a `package.json` `pnpm` field (both ignored by pnpm 11). `ts-builds doctor --fix` migrates them to `pnpm-workspace.yaml`, strips inert `.npmrc` lines, and prunes the `pnpm` field. Exotic keys (e.g. `packageExtensions`) and pre-existing target keys are reported for manual migration rather than altered.

For a complete step-by-step runbook covering the full 2.x → 3.0.0 / pnpm 10 → 11 upgrade — including the `ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY`, `ERR_PNPM_NO_MATURE_MATCHING_VERSION`, and `ERR_PNPM_IGNORED_BUILDS` gotchas with exact fixes — see **references/standardization.md § "Migrating 2.x → 3.0.0 (pnpm 10 → 11)"**.

## Common Workflows

### Creating a New Library

1. **Clone and customize** (see references/template-setup.md)
2. **Develop** with `pnpm dev` (watch mode)
3. **Test** with `pnpm test:watch`
4. **Validate** with `pnpm validate` before commits
5. **Publish** with `npm publish` (prepublishOnly auto-validates)

### Standardizing an Existing Project

1. **Audit current setup** - identify gaps
2. **Update package.json** - scripts and dependencies
3. **Copy configurations** - tsdown, vitest, eslint
4. **Migrate build** - switch to tsdown with ESM-only
5. **Update exports** - proper ESM exports
6. **Test thoroughly** - ensure all builds work
7. **Update documentation** - new commands and workflows

### Publishing to npm

The template includes safety checks:

```json
{
  "scripts": {
    "prepublishOnly": "pnpm validate"
  }
}
```

This ensures every publish:

1. Formats code correctly
2. Passes all linting
3. Passes all tests
4. Builds successfully

**Publishing workflow:**

```bash
# Update version
npm version patch  # or minor, major

# Publish (prepublishOnly runs automatically)
npm publish --access public
```

## Architecture Patterns

### Environment-Based Builds

The tsdown configuration (line 3 in tsdown.config.ts) checks `NODE_ENV`:

```typescript
const isDev = process.env.NODE_ENV !== "production"

export default defineConfig({
  outDir: isDev ? "lib" : "dist",
  minify: !isDev,
  sourcemap: isDev,
  // ...
})
```

**Why two output directories?**

- `lib/` - Fast development builds, easier debugging
- `dist/` - Optimized production builds, what npm gets

### File Organization

```
project/
├── src/
│   ├── index.ts           # Main entry point
│   └── **/*.ts            # All source files
├── test/
│   └── *.spec.ts          # Vitest tests
├── lib/                   # Dev builds (gitignored)
├── dist/                  # Prod builds (gitignored)
├── tsdown.config.ts         # Build config
├── vitest.config.ts       # Test config
├── eslint.config.js      # Lint config
├── .prettierrc            # Format config (optional)
└── package.json           # Scripts + exports
```

## Troubleshooting

### Build Issues

**"Cannot find module" errors:**

- Check package.json exports match build outputs
- Verify .js files exist in dist/
- Ensure types field points to .d.ts file

**Watch mode not working:**

- Check tsdown.config.ts has watch: true for dev
- Verify NODE_ENV is not set to "production"

### Test Issues

**Tests not found:**

- Check vitest.config.ts includes correct pattern
- Verify test files end in .spec.ts or .test.ts
- Ensure test/ directory exists

**Coverage incomplete:**

- Check coverage.include in vitest.config.ts
- Add exclude patterns for generated files

### Import Issues

**ESM import problems:**

- Verify package.json has `"type": "module"`
- Check package.json exports use correct paths
- Verify .js files are generated in dist/

**Type definitions missing:**

- Ensure tsdown config has `dts: true`
- Check .d.ts files generated in dist/
- Verify types field in package.json

## Migration Checklist

When applying these standards to an existing project:

- [ ] Install ts-builds: `pnpm add -D ts-builds tsdown`
- [ ] Run init: `npx ts-builds init`
- [ ] Update package.json scripts to use ts-builds CLI
- [ ] (Optional) Create ts-builds.config.json for customization
- [ ] Run cleanup: `npx ts-builds cleanup` to remove redundant deps
- [ ] Copy/extend tsdown.config.ts for your project
- [ ] Copy/extend vitest.config.ts for test patterns
- [ ] Use `ts-builds/eslint-functype` in eslint.config.mjs, with `lint.maxWarnings: 0` (`ts-builds/eslint` only to opt out of functype)
- [ ] Run doctor: `npx ts-builds doctor` must exit 0
- [ ] Update tsconfig.json for strict mode
- [ ] Update package.json exports for ESM-only format
- [ ] Migrate tests to Vitest (if using different framework)
- [ ] Update GitHub Actions to use `pnpm validate`
- [ ] Update documentation (README, CLAUDE.md)
- [ ] Test with `npx ts-builds validate`
- [ ] Verify published package works in ESM projects

## Resources

### Reference Documents

- **references/template-setup.md** - Complete guide for using the template
- **references/standardization.md** - Detailed migration guide for existing projects; includes the **"Migrating 2.x → 3.0.0 (pnpm 10 → 11)"** runbook at the end of the file
- **references/oxlint-oxfmt.md** - Moving a project from ESLint and Prettier to Oxlint and oxfmt
- **references/tooling-reference.md** - Configuration examples and patterns

### External Links

- **ts-builds Package**: https://github.com/jordanburke/ts-builds
- **tsdown Documentation**: https://tsdown.egoist.dev/
- **Vitest Documentation**: https://vitest.dev/
- **ESLint Flat Config**: https://eslint.org/docs/latest/use/configure/configuration-files

### Key Files to Reference

When working with ts-builds, these files contain the canonical configurations:

- `ts-builds.config.json` - Project-specific configuration
- `tsdown.config.ts` - Build configuration with environment logic
- `vitest.config.ts` - Test configuration with coverage
- `eslint.config.js` - Linting rules and TypeScript integration
- `package.json` - Scripts, exports, and dependency versions

## Best Practices

### Development Workflow

1. **Always use `pnpm dev`** during development for fast rebuilds
2. **Run `pnpm validate`** before committing changes
3. **Use `pnpm test:watch`** while writing tests
4. **Check `pnpm test:coverage`** to ensure adequate coverage

### Code Quality

1. **Enable strict TypeScript** - catches issues early
2. **Fix linting issues** - don't disable rules without good reason
3. **Write tests** - aim for high coverage on critical paths
4. **Format consistently** - let Prettier handle style

### Publishing

1. **Test locally** - use `npm link` to test before publishing
2. **Version semantically** - follow semver (major.minor.patch)
3. **Update changelog** - document changes for users
4. **Verify ESM works** - test in ESM projects

### Documentation

1. **Keep CLAUDE.md updated** - helps Claude Code assist you
2. **Document commands** - clear examples for all scripts
3. **Explain architecture** - help future maintainers
4. **Link to references** - point to this skill for standards
