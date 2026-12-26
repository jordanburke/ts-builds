# Project Standardization Guide

Complete guide for applying ts-builds standards to existing TypeScript projects.

## Overview

This guide helps you migrate existing TypeScript projects to use the standardized tooling, build configuration, and workflow from **ts-builds**.

## Quick Migration (Recommended)

The fastest way to standardize a project is using the ts-builds CLI:

```bash
# Install ts-builds (bundles all tooling)
pnpm add -D ts-builds tsdown

# Initialize (creates pnpm-workspace.yaml, and a functype oxlint.config.ts if there is no Oxlint config)
npx ts-builds init
npx ts-builds config

# Remove redundant dependencies
npx ts-builds cleanup

# Update package.json scripts (see below)

# Validate everything works
npx ts-builds validate
```

**Update package.json scripts:**

```json
{
  "scripts": {
    "validate": "ts-builds validate",
    "format": "ts-builds format",
    "lint": "ts-builds lint",
    "typecheck": "ts-builds typecheck",
    "test": "ts-builds test",
    "build": "ts-builds build",
    "dev": "ts-builds dev",
    "prepublishOnly": "pnpm validate"
  }
}
```

## Manual Migration (Alternative)

If you prefer more control, follow the detailed steps below.

## Pre-Migration Assessment

Before starting, analyze your current project:

### Current State Checklist

- [ ] What build tool are you using? (webpack, rollup, tsc, etc.)
- [ ] What test framework? (Jest, Mocha, AVA, etc.)
- [ ] Current linting setup? (ESLint with what config?)
- [ ] Module format? (CJS only, ESM only, or dual?)
- [ ] TypeScript configuration? (strict mode? target?)
- [ ] Script command naming? (build vs compile, test vs spec?)

### Compatibility Check

This standardization works best for:

- ✅ TypeScript libraries or packages
- ✅ Node.js modules (not browser-only apps)
- ✅ Projects targeting dual module format
- ✅ npm packages intended for publishing

May require adaptation for:

- ⚠️ React/Vue/Angular applications (keep framework tooling)
- ⚠️ Browser-only libraries (may not need CJS)
- ⚠️ Projects with complex webpack configs (evaluate if tsdown can replace)
- ⚠️ Monorepos (apply per package, not root)

## Migration Steps

### Step 1: Backup Current Project

```bash
# Create a backup branch
git checkout -b pre-standardization-backup

# Or create a full copy
cp -r . ../project-backup
```

### Step 2: Update package.json Scripts

Replace your existing scripts with the standardized pattern:

```json
{
  "scripts": {
    "validate": "pnpm format && pnpm lint && pnpm test && pnpm build",
    "format": "ts-builds format",
    "format:check": "ts-builds format:check",
    "lint": "ts-builds lint",
    "lint:check": "ts-builds lint:check",
    "test": "vitest run",
    "test:watch": "vitest",
    "test:coverage": "vitest run --coverage",
    "test:ui": "vitest --ui",
    "build": "rimraf dist && cross-env NODE_ENV=production tsdown",
    "build:watch": "tsdown --watch",
    "dev": "tsdown --watch",
    "prepublishOnly": "pnpm validate",
    "ts-types": "tsc --noEmit"
  }
}
```

**Key changes:**

- `validate` as the main pre-checkin command
- Clear separation: `format` vs `format:check`, `lint` vs `lint:check`
- Vitest for testing (replaces Jest/Mocha)
- tsdown for building (replaces webpack/rollup/tsc)
- `dev` for watch mode development

### Step 3: Update Dependencies

**Remove old dependencies:**

```bash
# Build tools (if using these)
pnpm remove webpack webpack-cli rollup @rollup/plugin-typescript

# Test frameworks (if using these)
pnpm remove jest ts-jest @types/jest mocha chai

# Old linting (if using these)
pnpm remove tslint
```

**Install new dependencies:**

```bash
# Build tool
pnpm add -D tsdown cross-env rimraf

# Testing
pnpm add -D vitest @vitest/coverage-v8 @vitest/ui

# Linting and formatting
pnpm add -D eslint @eslint/js
pnpm add -D typescript-eslint
pnpm add -D eslint-plugin-prettier
pnpm add -D eslint-plugin-simple-import-sort
pnpm add -D prettier

# TypeScript
pnpm add -D typescript @types/node ts-node

# Utilities
pnpm add -D globals
```

### Step 4: Create tsdown Configuration

Create `tsdown.config.ts` in project root:

```typescript
import { defineConfig } from "tsdown"

const isDev = process.env.NODE_ENV !== "production"

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  dts: true,
  splitting: false,
  sourcemap: isDev,
  clean: true,
  outDir: isDev ? "lib" : "dist",
  minify: !isDev,
  treeshake: !isDev,
})
```

**Customize for your project:**

- **Multiple entry points**: `entry: ["src/index.ts", "src/utils.ts"]`
- **Additional formats**: `format: ["esm", "cjs"]` (if CJS needed)
- **External dependencies**: `external: ["peer-dependency-name"]`
- **Bundle splitting**: `splitting: true` (for code splitting)

### Step 5: Create Vitest Configuration

Create `vitest.config.ts` in project root:

```typescript
import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html"],
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.spec.ts", "src/**/*.test.ts", "**/*.d.ts", "**/node_modules/**"],
    },
  },
})
```

**Migrate tests:**

If migrating from Jest:

```typescript
// Old Jest test
import { describe, test, expect } from "@jest/globals"

test("example", () => {
  expect(true).toBe(true)
})

// New Vitest test (very similar!)
import { describe, it, expect } from "vitest"

it("example", () => {
  expect(true).toBe(true)
})
```

Most Jest tests work with minimal changes. Main differences:

- Import from `vitest` instead of `@jest/globals`
- Use `it` instead of `test` (both work, but `it` is conventional)
- Some advanced mocking APIs may differ

### Step 6: Create ESLint Configuration

With the ts-builds CLI, skip this and Step 7: Oxlint and oxfmt come with it, and `ts-builds init` writes their config. These steps are for a project that keeps ESLint and Prettier.

**Use the functype preset** (`ts-builds init` writes this when `lint.tool` is `"eslint"`):

```javascript
// eslint.config.mjs
import functypeConfig from "ts-builds/eslint-functype"

export default [...functypeConfig]
```

Pair it with `"lint": { "maxWarnings": 0 }` in `ts-builds.config.json`, which `ts-builds config` writes. The preset is type-aware, so every linted file has to be in a `tsconfig.json`. `ts-builds/eslint` is the base with no functype rules: use it only to opt out, in a project that doesn't use functype. `ts-builds doctor` fails when `functype` is a dependency and the config imports only `ts-builds/eslint`, or when the installed ts-builds targets another functype major (ts-builds 5 for functype 2, 4.8 for functype 1).

Without ts-builds, the base config by hand looks like this. It has no functype rules.

Create `eslint.config.js` (flat config format, works with `"type": "module"` in package.json):

```javascript
import js from "@eslint/js"
import prettierRecommended from "eslint-plugin-prettier/recommended"
import simpleImportSort from "eslint-plugin-simple-import-sort"
import globals from "globals"
import tseslint from "typescript-eslint"

export default [
  {
    ignores: ["dist/**", "lib/**", "node_modules/**", "coverage/**"],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  prettierRecommended,
  {
    plugins: {
      "simple-import-sort": simpleImportSort,
    },
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.es2021,
      },
      ecmaVersion: 2020,
      sourceType: "module",
    },
    rules: {
      "prettier/prettier": ["error", {}, { usePrettierrc: true }],
      "@typescript-eslint/no-unused-vars": "off",
      "@typescript-eslint/explicit-function-return-type": "off",
      "simple-import-sort/imports": "error",
      "simple-import-sort/exports": "error",
    },
  },
]
```

Key points:

- `tseslint.configs.recommended` provides the TypeScript parser, plugin, and rules (spread as array)
- `prettierRecommended` provides the Prettier plugin and config-prettier rules (single object)
- Only `simple-import-sort` needs manual plugin declaration

### Step 7: Create Prettier Configuration

Create `.prettierrc` (or add to package.json):

```json
{
  "semi": false,
  "trailingComma": "all",
  "singleQuote": false,
  "printWidth": 120,
  "tabWidth": 2,
  "endOfLine": "auto"
}
```

Or in package.json:

```json
{
  "prettier": {
    "semi": false,
    "trailingComma": "all",
    "singleQuote": false,
    "printWidth": 120,
    "tabWidth": 2,
    "endOfLine": "auto"
  }
}
```

### Step 8: Update TypeScript Configuration

Update `tsconfig.json` for strict mode:

```json
{
  "compilerOptions": {
    "target": "ESNext",
    "module": "ESNext",
    "lib": ["ESNext"],
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "declaration": true,
    "declarationMap": true,
    "esModuleInterop": true,
    "forceConsistentCasingInFileNames": true,
    "strict": true,
    "noImplicitAny": false,
    "strictPropertyInitialization": false,
    "skipLibCheck": true,
    "outDir": "./dist",
    "rootDir": "./src"
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "dist", "lib", "**/*.spec.ts", "**/*.test.ts"]
}
```

**Key settings:**

- `strict: true` - Enable all strict checks
- `noImplicitAny: false` - Pragmatic: allow implicit any in some cases
- `strictPropertyInitialization: false` - Easier constructor patterns
- `target: "ESNext"` - Let tsdown handle transpilation
- `declaration: true` - Generate .d.ts files (though tsdown handles this)

### Step 9: Update package.json Exports

Update your package.json for ESM-only format:

```json
{
  "name": "your-package",
  "version": "1.0.0",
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
  },
  "files": ["lib", "dist"]
}
```

**For multiple entry points:**

```json
{
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js",
      "default": "./dist/index.js"
    },
    "./utils": {
      "types": "./dist/utils.d.ts",
      "import": "./dist/utils.js",
      "default": "./dist/utils.js"
    }
  }
}
```

### Step 10: Update .gitignore

Ensure these are ignored:

```
# Build outputs
dist/
lib/

# Dependencies
node_modules/

# Coverage
coverage/
.nyc_output/

# IDE
.vscode/
.idea/

# OS
.DS_Store
Thumbs.db

# Logs
*.log
npm-debug.log*
pnpm-debug.log*

# Environment
.env
.env.local
```

### Step 11: Test the Migration

```bash
# Clean old builds
rm -rf dist lib build out

# Install dependencies
pnpm install

# Try the dev workflow
pnpm dev

# In another terminal, run tests
pnpm test:watch

# Run full validation
pnpm validate
```

**If validation passes**, migration is successful!

### Step 12: Update CI/CD Pipelines

Update GitHub Actions workflows:

**Before:**

```yaml
- run: npm run build
- run: npm run lint
- run: npm run test
```

**After:**

```yaml
- name: Setup pnpm
  uses: pnpm/action-setup@v2
  with:
    version: 10

- run: pnpm install
- run: pnpm validate
```

Simple and consistent!

### Step 13: Update Documentation

Update your project documentation:

**README.md:**

```markdown
## Development

# Install dependencies

pnpm install

# Development mode (watch)

pnpm dev

# Run tests

pnpm test

# Validate before commit

pnpm validate
```

**CLAUDE.md:**

Add standardized commands section (see template's CLAUDE.md).

## Migration Patterns

### From Webpack to tsdown

**Old webpack.config.js:**

```javascript
module.exports = {
  entry: "./src/index.ts",
  output: {
    filename: "bundle.js",
    library: "MyLib",
    libraryTarget: "umd",
  },
  module: {
    rules: [{ test: /\.ts$/, use: "ts-loader" }],
  },
}
```

**New tsdown.config.ts:**

```typescript
export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  dts: true,
  splitting: false,
  sourcemap: true,
  clean: true,
})
```

Benefits:

- ✅ Simpler configuration
- ✅ Built-in TypeScript support
- ✅ Automatic dual format
- ✅ Much faster builds

### From Rollup to tsdown

**Old rollup.config.js:**

```javascript
import typescript from "@rollup/plugin-typescript"

export default {
  input: "src/index.ts",
  output: [
    { file: "dist/index.js", format: "cjs" },
    { file: "dist/index.esm.js", format: "es" },
  ],
  plugins: [typescript()],
}
```

**New tsdown.config.ts:**

```typescript
export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  dts: true,
})
```

Same output, less config!

### From Jest to Vitest

**Old jest.config.js:**

```javascript
module.exports = {
  preset: "ts-jest",
  testEnvironment: "node",
  collectCoverageFrom: ["src/**/*.ts"],
  coveragePathIgnorePatterns: ["/node_modules/", "/test/"],
}
```

**New vitest.config.ts:**

```typescript
export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["**/*.spec.ts", "**/*.test.ts"],
    },
  },
})
```

**Test migration:**

Most Jest tests work as-is! Just change imports:

```typescript
// Change this:
import { describe, test, expect } from "@jest/globals"

// To this:
import { describe, it, expect } from "vitest"
```

### From TSLint to ESLint

If you're still using TSLint (deprecated):

1. **Remove TSLint**: `pnpm remove tslint`
2. **Install ESLint**: Follow Step 6 above
3. **Migrate rules**: Most TSLint rules have ESLint equivalents
4. **Run migration**: `npx tslint-to-eslint-config` (if needed)

## Common Issues and Solutions

### Issue: "Module not found" after migration

**Problem**: Import paths changed or external dependencies not configured.

**Solution**:

```typescript
// tsdown.config.ts
export default defineConfig({
  external: ["peer-dependency-name"], // Don't bundle peer deps
})
```

### Issue: Tests not running

**Problem**: Test files not found or wrong pattern.

**Solution**: Check vitest.config.ts includes your test pattern:

```typescript
test: {
  include: ['**/*.{test,spec}.{ts,tsx}'],  // Adjust pattern
}
```

### Issue: Build outputs to wrong directory

**Problem**: Old build artifacts in different locations.

**Solution**:

```bash
# Clean everything
rm -rf dist lib build out .next .nuxt

# Rebuild
pnpm build
```

### Issue: Types not generated

**Problem**: TypeScript declaration files missing.

**Solution**: Ensure tsdown.config.ts has `dts: true`:

```typescript
export default defineConfig({
  dts: true, // Generate .d.ts files
})
```

### Issue: Linting fails on valid code

**Problem**: ESLint rules too strict or misconfigured.

**Solution**: Adjust rules in eslint.config.js:

```javascript
rules: {
  "@typescript-eslint/no-explicit-any": "warn", // Change from "error" to "warn"
  // Or disable specific rules:
  "@typescript-eslint/no-unused-vars": "off",
}
```

### Issue: Format conflicts between Prettier and ESLint

**Problem**: Competing formatting rules.

**Solution**: Use `eslint-plugin-prettier/recommended` which bundles config-prettier:

```javascript
import prettierRecommended from "eslint-plugin-prettier/recommended"

export default [
  // ... other configs
  prettierRecommended, // Includes prettier plugin + config-prettier
  // ... your custom rules
]
```

## Validation Checklist

After migration, verify:

- [ ] `pnpm install` completes without errors
- [ ] `pnpm dev` builds successfully
- [ ] `pnpm test` passes all tests
- [ ] `pnpm lint` reports no errors
- [ ] `pnpm format:check` shows code is formatted
- [ ] `pnpm build` produces dist/ with .js and .d.ts files
- [ ] `pnpm validate` passes completely
- [ ] Old build artifacts removed
- [ ] package.json exports configured correctly
- [ ] CI/CD updated to use `pnpm validate`
- [ ] Documentation updated with new commands

## Rollback Plan

If migration fails or causes issues:

```bash
# Revert to backup
git checkout pre-standardization-backup

# Or restore from copy
rm -rf project-dir
cp -r ../project-backup project-dir
```

## Benefits After Migration

Once standardized, you gain:

1. **Consistency** - Same commands across all projects
2. **Modern tooling** - Faster builds with tsdown, better DX with Vitest
3. **Dual format** - Automatic CommonJS and ES module support
4. **Type safety** - Strict TypeScript configuration
5. **Quality gates** - Single `validate` command ensures everything passes
6. **CI/CD simplicity** - One command to rule them all
7. **Documentation** - Clear, consistent developer experience

## Next Steps

After successful migration:

1. **Train your team** - Share new commands and workflow
2. **Update CI/CD** - Simplify to `pnpm validate`
3. **Publish new version** - If npm package, publish with new build
4. **Monitor issues** - Watch for any compatibility problems
5. **Iterate** - Adjust configuration as needed

## Resources

- **ts-builds Package**: https://github.com/jordanburke/ts-builds
- **tsdown Documentation**: https://tsdown.egoist.dev/
- **Vitest Migration**: https://vitest.dev/guide/migration.html
- **ESLint Flat Config**: https://eslint.org/docs/latest/use/configure/configuration-files

## Migrating 2.x → 3.0.0 (pnpm 10 → 11)

Runbook for upgrading a consumer project from ts-builds 2.x + pnpm 10 to ts-builds 3.x + pnpm 11. Each step lists the command and the specific error or condition it resolves. Work through them in order.

### Step 1: Bump ts-builds

In the consumer project's `package.json`, update the devDependency:

```json
"ts-builds": "^3.0.0"
```

### Step 2: Run the doctor fix

```bash
pnpm exec ts-builds doctor --fix
```

This performs the mechanical config migration automatically:

- Relocates `public-hoist-pattern[]` from `.npmrc` into `pnpm-workspace.yaml` as `publicHoistPattern`
- Relocates `overrides` and `peerDependencyRules` from the `package.json` `pnpm` field into `pnpm-workspace.yaml`
- Strips the inert `.npmrc` lines
- Prunes the `package.json` `pnpm` field

Exotic `pnpm` keys (e.g. `packageExtensions`) and pre-existing target keys are reported for manual migration rather than altered.

### Step 3: Switch pnpm to version 11

```bash
corepack use pnpm@11
```

**Known gotcha — non-interactive shell abort:**

In a non-interactive shell (CI, subprocess), this command may abort with:

```
ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY
```

This happens because the pnpm 11 store migration purges `node_modules` and requires a TTY confirmation prompt. Recover by re-running the install with `CI=true`:

```bash
CI=true pnpm install
```

The lockfile remains at `lockfileVersion: 9.0` — this is expected.

### Step 4: Resolve ERR_PNPM_NO_MATURE_MATCHING_VERSION

pnpm 11's `minimumReleaseAge` default (1440 minutes / 1 day) refuses dependency versions published less than 24 hours ago. This only affects fresh `pnpm add` calls and lockfile re-resolutions — CI installs from a committed `pnpm-lock.yaml` are unaffected.

**Error pattern** (verified against pnpm 11.5.2 — each flagged package is named with its `pkg@version`):

```
 ERR_PNPM_NO_MATURE_MATCHING_VERSION  <pkg>@<version> was published within the minimumReleaseAge cutoff
```

**Fix:** Add an `minimumReleaseAgeExclude` list to `pnpm-workspace.yaml`.

Two forms are accepted:

- **Pinned `pkg@version`** — exclude a specific just-published version. Use when the semver range resolves to a version that has no aged-enough alternative. Do NOT downgrade instead — a pinned exclude is the correct response. Example: if `@types/node@^24.13.1` resolves only to `@types/node@24.13.1` (just published), add the pinned form.
- **Bare `pkg`** — exclude all versions of a package (all versions). Use for first-party libraries you control and trust, so you can install your own just-published packages without waiting 24 hours.

```yaml
# pnpm-workspace.yaml
minimumReleaseAgeExclude:
  - "@types/node@24.13.1" # pinned: only this exact version excluded
  - ts-builds # bare: all versions — first-party, trusted
  - functype # bare: first-party
  - functype-os # bare: first-party (example functype sub-package)
```

Documented default set of bare (first-party) excludes: `ts-builds`, `functype`, and any `functype-*` packages you publish.

### Step 5: Resolve ERR_PNPM_IGNORED_BUILDS

pnpm 11's `strictDepBuilds: true` makes an un-approved dependency build script a **hard error** (pnpm 10 only warned).

**Error pattern:**

```
ERR_PNPM_IGNORED_BUILDS
```

**Fix:** Add an `allowBuilds` map to `pnpm-workspace.yaml`. The map accepts package name → boolean: `true` approves the build script; `false` explicitly declines it (still suppresses the error).

Real-world example: `esbuild` triggers this error, but its build script is NOT needed — its binary ships via `@esbuild/<platform>` optional dependencies. Setting `false` is correct and produces a green build:

```yaml
# pnpm-workspace.yaml
allowBuilds:
  esbuild: false # build script not needed; binary via @esbuild/<platform> optional deps
  some-native-pkg: true # approve a package that genuinely needs its build script
```

`esbuild: false` is the ts-builds default. Only set `true` for packages that genuinely require their build script to function.

### Step 6: Validate

Run a clean install followed by the full validate chain:

```bash
pnpm install
pnpm validate
```

Both must pass with no errors. If `pnpm validate` invokes the ts-builds validate chain, it runs format, lint, typecheck, test, and build in sequence.
