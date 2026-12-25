# Oxlint and oxfmt

Lint with Oxlint and format with oxfmt instead of ESLint and Prettier. The rules and the style are the same, and both
run several times faster. New projects from `ts-builds-template` already use them. In ts-builds itself they are opt-in, so
ESLint and Prettier stay the default until a project sets the two switches below. Needs ts-builds 5.1.1 or later, and Node
22.18 or later.

The [README section](https://github.com/jordanburke/ts-builds#oxlint-and-oxfmt-opt-in) says what each setting does. This
file is the steps for moving a project.

## Before you start

Save what ESLint reports, to compare with later: `pnpm lint:check > /tmp/eslint.txt`.

Stay on ESLint when the project:

- keeps known hits in `eslint-suppressions.json`. Oxlint 1.99 can't read it.
- uses `ts-builds/eslint-boundaries`. It hasn't been tried in Oxlint.
- has ESLint plugins that don't run in Oxlint. Many do, through `jsPlugins`, so try them first.

## Move a project

1. Install, with the Oxc tools pinned exactly. In a pnpm workspace, install once at the root with `-w`:

   ```bash
   pnpm add -D ts-builds@^5.1.1 typescript@^6.0.3
   pnpm add -D -E oxlint oxlint-tsgolint oxfmt "@typescript/native@npm:typescript@7.1.2"
   ```

   Keep both TypeScripts. `@typescript/native` is 7.1: it provides `tsc`, and the functype rules get their types from it.
   Without `typescript` 6 beside it, pnpm gives typescript-eslint version 7, and ESLint no longer loads.
   `ts-builds cleanup` offers to remove `typescript`, so answer no.

2. Set the switches in `ts-builds.config.json`, in every package of a workspace. Keep the project's own `maxWarnings`:

   ```json
   {
     "lint": { "tool": "oxlint", "maxWarnings": 0 },
     "format": { "tool": "oxfmt" }
   }
   ```

   Replace a custom command such as `eslint ./src ./test --max-warnings=0` with `"includeTests": true` and
   `"maxWarnings": 0` under `lint`.

   Remove `lint.useProjectEslint` if it's set. Lint stops when both are there.

3. Delete `eslint.config.*` and write `oxlint.config.ts` with the preset the project had: `ts-builds/oxlint-functype` for
   `ts-builds/eslint-functype`, or `ts-builds/oxlint` for `ts-builds/eslint`.

   ```typescript
   export { default } from "ts-builds/oxlint-functype"
   ```

   In a workspace, write one at the root for every package, or one in each package. Don't run `ts-builds init` there: at the root it writes an ESLint config again, and in a package it adds a second
   `pnpm-workspace.yaml`.

4. Move the project's own settings over by hand. Spread the preset, and put overrides after the preset's, because the last
   match wins:

   ```typescript
   import functype from "ts-builds/oxlint-functype"

   export default {
     ...functype,
     ignorePatterns: [...functype.ignorePatterns, "src/generated/**"],
     overrides: [...functype.overrides, { files: ["test/**/*.ts"], rules: { "functype/no-let": "off" } }],
   }
   ```

   `@typescript-eslint/x` is `typescript/x`, except `no-unused-vars`, `no-unused-expressions` and `no-array-constructor`,
   which have no prefix.

5. Remove the `"prettier": "ts-builds/prettier"` key, or a `.prettierrc` with the same style. For a style of your own, run
   `npx oxfmt --migrate prettier` first. Keep `.prettierignore`, which oxfmt reads.

6. Replace any direct `prettier` call. Bare `oxfmt` uses its own defaults, with semicolons and 100 columns, so pass the
   style: `oxfmt -c node_modules/ts-builds/oxfmt-config.json --check README.md scripts`. The path is from the folder that
   has ts-builds installed, which in a workspace may only be the root.

7. Tell Dependabot to skip the next TypeScript major, and update the docs that name ESLint or Prettier.

   ```yaml
   ignore:
     # TypeScript 7 is installed as @typescript/native. typescript stays on 6 beside it.
     - dependency-name: "typescript"
       update-types: ["version-update:semver-major"]
   ```

8. Run `pnpm validate`, then compare `pnpm lint:check` with the saved ESLint output. The formatter may change a few lines.

## What to expect

- **`no-unsafe-optional-chaining` finds more.** Oxlint sees through a cast, as in `(options?.headers as Headers).get("x")`,
  and ESLint doesn't. In a test, assert on the value itself:
  `expect(options?.headers).toHaveProperty("Content-Type", "application/json")`.
- **`prefer-optional-chain` is off,** because Oxlint's version is experimental.
- **Disable comments keep working,** ESLint names included. Remove those for rules Oxlint doesn't run: they warn as unused.
- **`lint` no longer checks formatting.** `format:check` does, and `ts-builds ci` runs both.
- **oxfmt tidies TOML inside Markdown,** which Prettier leaves alone. `.toml` files are skipped, unless you
  migrated a Prettier config of your own: then add `**/*.toml` to its `ignorePatterns`.
- **Editors:** use the Oxc extension. Prettier's format-on-save falls back to its own defaults and adds semicolons.
- **React Compiler rules** need another name, because Oxlint has its own `react-hooks`. Add
  `{ name: "react-compiler", specifier: "eslint-plugin-react-hooks" }` to `jsPlugins`, add `"react"` to `plugins`, and call
  the rules `react-compiler/*`. `rules-of-hooks` and `exhaustive-deps` are built in and keep the `react-hooks/` prefix.
