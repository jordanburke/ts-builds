import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

/**
 * What a new project gets from ts-builds alone: Oxlint and oxfmt that run, typed and functype rules included, and
 * no ESLint or Prettier. The other specs run from this repo, whose own `node_modules` has all of them. Runs after
 * the build, as validate:bootstrap does.
 */
const state = { scratch: "" }
const project = (path = "."): string => join(state.scratch, "project", path)

const write = (path: string, content: string): void => {
  mkdirSync(dirname(project(path)), { recursive: true })
  writeFileSync(project(path), content)
}

const run = (command: string, ...args: string[]): { status: number | null; output: string } => {
  const env = { ...process.env, NO_COLOR: "1", TS_BUILDS_TELEMETRY: "0" }
  const { status, stdout, stderr } = spawnSync(command, args, { cwd: project(), encoding: "utf-8", env })
  return { status, output: `${stdout}${stderr}` }
}
const cli = (...args: string[]): { status: number | null; output: string } =>
  run(process.execPath, project("node_modules/ts-builds/dist/cli.js"), ...args)

describe("a project that installs only ts-builds and functype", () => {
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
          devDependencies: { "ts-builds": `file:${join(state.scratch, tarball)}` },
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
    const install = run("pnpm", "install", "--prefer-offline")
    if (install.status !== 0) throw new Error(install.output)
    cli("init")
  }, 180_000)

  afterAll(() => rmSync(state.scratch, { recursive: true, force: true }))

  it("doesn't get ESLint or Prettier", () => {
    const installed = readdirSync(project("node_modules/.pnpm"))
    expect(installed.filter((name) => /^(eslint|prettier|typescript-eslint)@/.test(name))).toEqual([])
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

  it.each([
    ["lint", "✗ ESLint is not installed"],
    ["format", "✗ Prettier is not installed"],
  ])("says what to install when %s asks for the old tool", (step, message) => {
    write("ts-builds.config.json", '{ "lint": { "tool": "eslint" }, "format": { "tool": "prettier" } }\n')
    const { status, output } = cli(step)
    rmSync(project("ts-builds.config.json"))
    expect(status).toBe(2)
    expect(output).toContain(message)
    expect(output).toContain("pnpm add -D")
  })
})
