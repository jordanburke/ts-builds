import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, dirname, join } from "node:path"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

/**
 * What a new project gets from ts-builds alone: Oxlint and oxfmt that run, typed and functype rules included, and
 * no ESLint or Prettier. The other specs run from this repo, whose own `node_modules` has all of them. Runs after
 * the build, as validate:bootstrap does.
 *
 * With npm the project also has an older `globals`, ESLint 8 (from typescript-eslint 7) and its own TypeScript. npm refuses an install when a peer range
 * doesn't fit, even an optional one, where pnpm warns. And npm links TypeScript 7.1 over the project's `tsc`.
 */
const state = { scratch: "" }

// `pnpm test` puts this repo's own tools on PATH, where Oxlint would find a tsgolint the project doesn't have.
const PATH = (process.env.PATH ?? "")
  .split(delimiter)
  .filter((dir) => !dir.startsWith(process.cwd()))
  .join(delimiter)

const project = (path = "."): string => join(state.scratch, "project", path)

const write = (path: string, content: string): void => {
  mkdirSync(dirname(project(path)), { recursive: true })
  writeFileSync(project(path), content)
}

const run = (command: string, ...args: string[]): { status: number | null; output: string } => {
  // pnpm sets NODE_PATH to this repo's packages, where a dependency ts-builds forgot would be found.
  const env = { ...process.env, PATH, NODE_PATH: "", NO_COLOR: "1", TS_BUILDS_TELEMETRY: "0" }
  const { status, stdout, stderr } = spawnSync(command, args, { cwd: project(), encoding: "utf-8", env })
  return { status, output: `${stdout}${stderr}` }
}
const cli = (...args: string[]): { status: number | null; output: string } =>
  run(process.execPath, project("node_modules/ts-builds/dist/cli.js"), ...args)

const MANAGERS = [
  { manager: "pnpm", store: "node_modules/.pnpm", extra: {} },
  {
    manager: "npm",
    store: "node_modules",
    extra: { globals: "16.5.0", "typescript-eslint": "7.18.0", typescript: "5.9.3" },
  },
]

describe.each(MANAGERS)("a project that installs ts-builds with $manager", ({ manager, store, extra }) => {
  beforeAll(() => {
    state.scratch = mkdtempSync(join(tmpdir(), "ts-builds-install-"))
    spawnSync("pnpm", ["pack", "--pack-destination", state.scratch], { cwd: process.cwd() })
    const tarball = readdirSync(state.scratch).find((name) => name.endsWith(".tgz")) ?? "no tarball"
    write(
      "package.json",
      `${JSON.stringify(
        {
          name: "fixture",
          type: "module",
          dependencies: { functype: "^2.0.0" },
          devDependencies: extra,
        },
        null,
        2,
      )}\n`,
    )
    write("pnpm-workspace.yaml", "packages:\n  - .\n")
    write(
      "tsconfig.json",
      '{ "extends": "ts-builds/tsconfig", "compilerOptions": { "rootDir": "src", "types": [] }, "include": ["src"] }\n',
    )
    // The project first, then ts-builds. npm is stricter about adding to an install than about a fresh one.
    const added = `ts-builds@file:${join(state.scratch, tarball)}`
    const steps = [["install"], manager === "pnpm" ? ["add", "-D", added] : ["install", "-D", added]]
    steps.forEach((args) => {
      const { status, output } = run(manager, ...args, "--prefer-offline")
      if (status !== 0) throw new Error(output)
    })
    // pnpm links this only in some layouts. Without it, Oxlint needs ts-builds to say where tsgolint is.
    rmSync(project("node_modules/.bin/tsgolint"), { force: true })
    cli("init")
  }, 180_000)

  afterAll(() => rmSync(state.scratch, { recursive: true, force: true }))

  it("doesn't get ESLint or Prettier", () => {
    const installed = readdirSync(project(store))
    expect(installed).toContainEqual(expect.stringMatching(/^oxlint(@|$)/))
    // The npm project has an ESLint of its own.
    const unwanted =
      manager === "pnpm" ? /^(eslint|prettier|typescript-eslint)@/ : /^(prettier|eslint-plugin-prettier)$/
    expect(installed.filter((name) => unwanted.test(name))).toEqual([])
    expect(existsSync(project("oxlint.config.ts"))).toBe(true)
  })

  it("lints with typed, functype and import-sort rules", () => {
    write(
      "src/a.ts",
      `import { Option } from "functype"
import { b } from "./b"
import { a } from "./a2"

export const parse = (s: string) => Option(s).toEither("empty")
parse("dropped")
Promise.resolve(a + b)
`,
    )
    write("src/a2.ts", "export const a = 1\n")
    write("src/b.ts", "export const b = 1\n")
    expect(cli("lint:check").status).toBe(1)
    const { rules } = JSON.parse(readFileSync(project(".ts-builds/lint-report.json"), "utf-8")) as { rules: object }
    expect(Object.keys(rules)).toEqual(
      expect.arrayContaining([
        "functype/no-floating-result",
        "simple-import-sort/imports",
        "typescript/no-floating-promises",
      ]),
    )
  }, 60_000)

  it("formats", () => {
    write("src/a.ts", "export const a = { b: 'c' };\n")
    expect(cli("format:check").status).toBe(1)
    expect(cli("format").status).toBe(0)
    expect(readFileSync(project("src/a.ts"), "utf-8")).toBe('export const a = { b: "c" }\n')
  })

  it.runIf(manager === "npm")("typechecks with the project's own TypeScript", () => {
    // 7.1 has dropped this option, and 5.9 accepts it.
    write("tsconfig.json", '{ "compilerOptions": { "moduleResolution": "node10", "types": [] }, "include": ["src"] }\n')
    write("src/a.ts", "export const a = 1\n")
    expect(cli("typecheck")).toMatchObject({ status: 0 })
  })

  it.each([
    // The npm project has an ESLint of its own.
    ...(manager === "pnpm" ? [["lint", "✗ ESLint is not installed"]] : []),
    ["format", "✗ Prettier is not installed"],
  ])("says what to install when %s asks for the old tool", (step = "", message = "") => {
    write("ts-builds.config.json", '{ "lint": { "tool": "eslint" }, "format": { "tool": "prettier" } }\n')
    const { status, output } = cli(step)
    rmSync(project("ts-builds.config.json"))
    expect(status).toBe(2)
    expect(output).toContain(message)
    expect(output).toContain("pnpm add -D")
  })
})
