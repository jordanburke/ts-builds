# Oxlint and oxfmt

Lint with Oxlint and format with oxfmt instead of ESLint and Prettier. The rules and the style are the same, and both
run several times faster. From ts-builds 5.3 they come with
ts-builds and are the default, and ESLint and Prettier are optional. Needs Node 22.18 or later.

The [README section](https://github.com/jordanburke/ts-builds#oxlint-and-oxfmt) says what each setting does. This
file is the steps for moving a project.

## Before you start

Save what ESLint reports, to compare with later: `pnpm lint:check > /tmp/eslint.txt`.

Stay on ESLint, as described at the end, when the project:

- uses `ts-builds/eslint-boundaries`. It hasn't been tried in Oxlint.
- has ESLint plugins that don't run in Oxlint. Many do, through `jsPlugins`, so try them first.

## Move a project

1. Update ts-builds, and remove ESLint, Prettier and their plugins from `package.json`:

   ```bash
   pnpm remove ts-builds
   pnpm add -D ts-builds@^5.3.0
   ```

   Remove it first: otherwise pnpm keeps the ESLint and Prettier already in the lockfile, because they fit ts-builds'
   optional peers. `grep "^  eslint@" pnpm-lock.yaml` prints nothing when they're gone.

   Projects on 5.1 or 5.2 also list `oxlint`, `oxlint-tsgolint`, `oxfmt` and `@typescript/native`. They can go, unless
   the project's own scripts, git hooks or editor run `oxlint` or `oxfmt` directly and it doesn't hoist them. Its own
   `@typescript/native` also makes `tsc` TypeScript 7.1 under pnpm.

2. In `ts-builds.config.json`, remove `lint.tool`, `format.tool` and `lint.useProjectEslint`. Keep the project's own
   `maxWarnings`. Replace a custom command such as `eslint ./src ./test --max-warnings=0` with `"includeTests": true` and
   `"maxWarnings": 0` under `lint`.

3. Delete `eslint.config.*` and write `oxlint.config.ts` with the preset the project had: `ts-builds/oxlint-functype` for
   `ts-builds/eslint-functype`, or `ts-builds/oxlint` for `ts-builds/eslint`.

   ```typescript
   export { default } from "ts-builds/oxlint-functype"
   ```

   In a workspace, write one at the root for every package, or one in each package. Don't run `ts-builds init` in a
   package: it adds a second `pnpm-workspace.yaml`.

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

7. Update the docs that name ESLint or Prettier.

8. Run `pnpm validate`, then compare `pnpm lint:check` with the saved ESLint output. The formatter may change a few lines.

## What to expect

- **Known hits in `eslint-suppressions.json` carry over.** Rename it to `oxlint-suppressions.json`, and `@typescript-eslint/x` in it to `typescript/x`, one per linted folder as
  before, and add it to `.prettierignore`: Oxlint writes it with no final newline. Oxlint 1.99 reads it but leaves the
  feature out of `--help`, so pin Oxlint and check after each upgrade that a new hit fails. `lint` lowers a count by itself
  when a hit is fixed. Don't run the `--suppress-all` that Oxlint's error text suggests: it lets new hits in.
- **CRLF files fail `format:check`.** For Windows checkouts, put `* text=auto eol=lf` in `.gitattributes`.
- **Lint stops while both linters have a config.** Delete `eslint.config.*`, or set `lint.tool`.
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

## Stay on ESLint and Prettier

1. Say so in `ts-builds.config.json`. Each switch works alone:

   ```json
   {
     "lint": { "tool": "eslint", "maxWarnings": 0 },
     "format": { "tool": "prettier" }
   }
   ```

2. Install what the presets load:

   ```bash
   pnpm add -D eslint @eslint/js typescript-eslint typescript@^6.0.3 eslint-config-prettier \
     eslint-plugin-prettier eslint-plugin-simple-import-sort globals prettier
   ```

   With `ts-builds/eslint-boundaries`, add `eslint-plugin-boundaries@7.4.5 eslint-import-resolver-typescript@4.4.6`.

A project with `lint.useProjectEslint: true` keeps ESLint without the first switch.
