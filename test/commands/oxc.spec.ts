import { spawnSync } from "node:child_process"
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, dirname, join } from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import type { LintReport } from "../../src/cli/lint-report"
import type { TelemetryPayload } from "../../src/cli/telemetry"

/** Runs the built CLI, with the real Oxlint and oxfmt that come with ts-builds. */
const root = join(__dirname, "..", "..")
const cli = join(root, "dist", "cli.js")
const state = { dir: "" }

beforeEach(() => {
  state.dir = mkdtempSync(join(tmpdir(), "ts-builds-oxc-"))
  write("package.json", JSON.stringify({ name: "fixture", type: "module" }))
})
afterEach(() => rmSync(state.dir, { recursive: true, force: true }))

function write(path: string, content: string): void {
  const file = join(state.dir, path)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, content)
}
const read = (path: string): string => readFileSync(join(state.dir, path), "utf-8")
const report = (): LintReport => JSON.parse(read(".ts-builds/lint-report.json")) as LintReport

type Finished = { status: number | null; output: string }
const run = (...args: string[]): Finished => runWith({}, ...args)

const runWith = (extra: NodeJS.ProcessEnv, ...args: string[]): Finished => spawnCli(state.dir, extra, args)
const runIn = (folder: string, ...args: string[]): Finished => spawnCli(join(state.dir, folder), {}, args)

function spawnCli(cwd: string, extra: NodeJS.ProcessEnv, args: ReadonlyArray<string>): Finished {
  const env = { ...process.env, NO_COLOR: "1", TS_BUILDS_TELEMETRY: "0", ...extra }
  // The timeout is for a tool that hangs, which would otherwise hang the suite.
  const result = spawnSync(process.execPath, [cli, ...args], {
    cwd,
    encoding: "utf-8",
    env,
    timeout: 20_000,
    killSignal: "SIGKILL",
  })
  return { status: result.status, output: `${result.stdout}${result.stderr}` }
}

function link(...names: string[]): void {
  names.forEach((name) => {
    const path = join(state.dir, "node_modules", name)
    mkdirSync(dirname(path), { recursive: true })
    symlinkSync(name === "ts-builds" ? root : join(root, "node_modules", name), path)
  })
}

describe("Oxlint, the default linter", () => {
  const setUp = (lint: object = {}, preset = "ts-builds/oxlint-functype"): void => {
    link("ts-builds", "functype")
    write("ts-builds.config.json", JSON.stringify({ lint }))
    write("oxlint.config.ts", `export { default } from "${preset}"\n`)
    write(
      "tsconfig.json",
      JSON.stringify({
        compilerOptions: { strict: true, target: "es2022", module: "esnext", moduleResolution: "bundler", types: [] },
        include: ["src", "test"],
      }),
    )
  }

  it("reports core, typescript-eslint, import-sort and functype rules, types included", () => {
    setUp()
    write(
      "src/a.ts",
      `import { Option } from "functype"
import { b } from "./b"
import { a } from "./a2"

export const parse = (s: string) => Option(s).toEither("empty")
parse("dropped")
Promise.resolve(1)
export const c = [a, b] as any
`,
    )
    write("src/a2.ts", "export const a = 1\n")
    write("src/b.ts", "export const b = 1\n")
    const { status, output } = run("lint:check")
    expect(status).toBe(1)
    const rules = Object.keys(report().rules ?? {})
    expect(rules).toEqual(
      expect.arrayContaining([
        "functype/no-floating-result",
        "simple-import-sort/imports",
        "typescript/no-explicit-any",
        "typescript/no-floating-promises",
      ]),
    )
    expect(report().fileCount).toBe(3)
    expect(output).toContain("6:1  error")
    expect(output).toContain("functype/no-floating-result")
  })

  it("reports telemetry under ESLint's rule names, with Oxlint's version, all files and the active rules", () => {
    setUp()
    write("src/a.ts", 'const unused = 1\nexport const a = (xs: any) => xs.push("x")\n')
    write("src/b.ts", "export const b = 1\n")
    const { status, output } = runWith({ DO_NOT_TRACK: "", TS_BUILDS_TELEMETRY_DEBUG: "1" }, "lint:check")
    expect(status).toBe(1)
    const json = output.slice(output.indexOf("{", output.indexOf("[ts-builds telemetry]")))
    const payload = JSON.parse(json) as TelemetryPayload
    expect(payload).toMatchObject({
      package: "fixture",
      files: 2,
      rules: {
        "@typescript-eslint/no-explicit-any": { errors: 1, warnings: 0, silenced: 0 },
        "@typescript-eslint/no-unused-vars": { errors: 1, warnings: 0, silenced: 0 },
      },
      enabled: { "functype/prefer-option": "error", "@typescript-eslint/no-unnecessary-condition": "warn" },
    })
    expect(payload.versions.oxlint).toMatch(/^1\./)
    expect(payload.versions).toHaveProperty("eslint-plugin-functype")
    expect(payload.versions).not.toHaveProperty("eslint")
    expect(json).not.toContain(state.dir)
    // The lint report keeps Oxlint's own names.
    expect(Object.keys(report().rules ?? {})).toContain("typescript/no-explicit-any")
  })

  it.each([
    ["fails", 'console.error("print-config failed"); process.exit(1)'],
    ["hangs", "setInterval(() => {}, 1000)"],
  ])("sends the run without its active rules when Oxlint's --print-config %s", (_, printConfig) => {
    setUp()
    write("src/a.ts", "export const a = 1\n")
    write("node_modules/oxlint/package.json", JSON.stringify({ version: "1.0.0", bin: { oxlint: "cli.cjs" } }))
    write(
      "node_modules/oxlint/cli.cjs",
      `if (process.argv.includes("--print-config")) {
  require("node:fs").writeFileSync("asked", "")
  ${printConfig}
} else console.log(JSON.stringify({ diagnostics: [], number_of_files: 1 }))
`,
    )
    // Off, it doesn't ask for the config at all.
    expect(run("lint:check")).toEqual({ status: 0, output: "" })
    expect(existsSync(join(state.dir, "asked"))).toBe(false)
    const { status, output } = runWith({ DO_NOT_TRACK: "", TS_BUILDS_TELEMETRY_DEBUG: "1" }, "lint:check")
    expect(status).toBe(0)
    expect(existsSync(join(state.dir, "asked"))).toBe(true)
    expect(output).not.toContain("print-config failed")
    const payload = JSON.parse(output.slice(output.indexOf("{"))) as TelemetryPayload
    expect(payload).toMatchObject({ files: 1, rules: {} })
    expect(payload).not.toHaveProperty("enabled")
  })

  it("fixes in fix mode, honours eslint-disable comments, and passes when clean", () => {
    setUp()
    write("src/a.ts", 'import { b } from "./b"\nimport { a } from "./a2"\n\nexport const c = a + b\n')
    write("src/a2.ts", "// eslint-disable-next-line @typescript-eslint/no-explicit-any\nexport const a = 1 as any\n")
    write("src/b.ts", "export const b = 1\n")
    expect(run("lint")).toEqual({ status: 0, output: "" })
    expect(read("src/a.ts")).toMatch(/^import \{ a \}/)
    expect(report()).toMatchObject({ fix: true, errorCount: 0 })
  })

  it("warns about a disable comment that silences nothing, as ESLint does", () => {
    setUp({ maxWarnings: 0 })
    write("src/a.ts", "// eslint-disable-next-line @typescript-eslint/no-explicit-any\nexport const a = 1\n")
    expect(run("lint:check").status).toBe(1)
    expect(report().warningCount).toBe(1)
  })

  it("shows the warnings and fails when the project's own Oxlint config limits them", () => {
    setUp()
    write(
      "oxlint.config.ts",
      `import functype from "ts-builds/oxlint-functype"

export default { ...functype, options: { ...functype.options, maxWarnings: 0 } }
`,
    )
    write("src/a.ts", "export const a = (s: string) => (s === undefined ? 1 : 2)\n")
    const { status, output } = run("lint:check")
    expect(status).toBe(1)
    expect(output).toContain("typescript/no-unnecessary-condition")
    expect(output).toContain("more warnings than its own config allows: 1.")
    expect(report()).toMatchObject({ warningCount: 1, errorCount: 0 })
  })

  it("applies lint.maxWarnings and lint.includeTests", () => {
    setUp({ maxWarnings: 0, includeTests: true })
    write("src/a.ts", "export const a = 1\n")
    write("test/a.ts", "export const flag = (s: string | undefined) => (s === undefined ? 1 : 2)\n")
    expect(run("lint:check").status).toBe(0)
    expect(report().fileCount).toBe(2)
    write("src/a.ts", "export const a = (s: string) => (s === undefined ? 1 : 2)\n")
    const { status, output } = run("lint:check")
    expect(status).toBe(1)
    expect(output).toContain("✗ Oxlint found too many warnings (maximum: 0): 1.")
  })

  it.each([
    ["there is no config", () => rmSync(join(state.dir, "oxlint.config.ts")), "No Oxlint config found"],
    ["the config is broken", () => write("oxlint.config.ts", 'export default { rules: { "x/y": "error" } }'), "'x'"],
    ["no file matches", () => rmSync(join(state.dir, "src/a.ts")), "no files to lint"],
  ])("stops with exit code 2 and a fatal report when %s", (_, breakIt, message) => {
    setUp()
    write("src/a.ts", "export const a = 1\n")
    breakIt()
    const { status, output } = run("lint:check")
    expect(output).toContain(message)
    expect(status).toBe(2)
    expect(report().fatal).toBe(true)
  })

  it("says what to do about an ESLint config, instead of linting without its rules", () => {
    setUp()
    write("src/a.ts", "export const a = 1\n")
    rmSync(join(state.dir, "oxlint.config.ts"))
    write("eslint.config.mjs", 'export { default } from "ts-builds/eslint-functype"\n')
    const { status, output } = run("lint:check")
    expect(status).toBe(2)
    expect(output).toContain("doesn't read eslint.config.mjs")
    expect(output).toContain('"lint": { "tool": "eslint" }')
    expect(output).toContain("pnpm add -D eslint @eslint/js")
    expect(report().fatal).toBe(true)
  })

  it("stops when an ESLint config sits beside the Oxlint one, until the project names its linter", () => {
    setUp()
    write("src/a.ts", "export const a = 1\n")
    write("eslint.config.mjs", "export default []\n")
    const { status, output } = run("lint:check")
    expect(status).toBe(2)
    expect(output).toContain("both eslint.config.mjs and oxlint.config.ts")
    expect(report().fatal).toBe(true)
    write("ts-builds.config.json", JSON.stringify({ lint: { tool: "oxlint" } }))
    expect(run("lint:check").status).toBe(0)
  })

  it.each([
    ["an npm workspace root", "package.json", '{ "workspaces": ["packages/*"] }', 2],
    ["a repo root", ".git/HEAD", "", 2],
    ["a folder above the project", "README.md", "", 0],
  ])("counts an ESLint config in %s as the project's own, or not", (_, marker, content, status) => {
    setUp()
    write(marker, content)
    write("eslint.config.mjs", "export default []\n")
    write("packages/a/.oxlintrc.json", "{}\n")
    write("packages/a/package.json", '{ "name": "a" }\n')
    write("packages/a/src/a.js", "export const a = 1\n")
    expect(runIn("packages/a", "lint:check").status).toBe(status)
  })

  it("prefers the project's own Oxlint", () => {
    setUp()
    write("src/a.ts", "export const a = 1\n")
    write("node_modules/oxlint/package.json", JSON.stringify({ version: "1.0.0", bin: { oxlint: "cli.cjs" } }))
    write("node_modules/oxlint/cli.cjs", 'console.log("the project\'s own"); process.exit(1)\n')
    expect(run("lint:check")).toMatchObject({ status: 2, output: expect.stringContaining("project's own") as string })
  })

  it("rejects an unknown tool, and useProjectEslint beside oxlint", () => {
    write("ts-builds.config.json", JSON.stringify({ lint: { tool: "tslint" } }))
    expect(run("lint")).toMatchObject({ status: 2, output: expect.stringContaining('not "tslint"') as string })
    write("ts-builds.config.json", JSON.stringify({ lint: { tool: "oxlint", useProjectEslint: true } }))
    expect(run("lint")).toMatchObject({ status: 2, output: expect.stringContaining("Remove one") as string })
  })

  it("init writes oxlint.config.ts, and doctor reads it", () => {
    setUp()
    write("package.json", JSON.stringify({ name: "fixture", dependencies: { functype: "^2.0.0" } }))
    rmSync(join(state.dir, "oxlint.config.ts"))
    run("init")
    expect(read("oxlint.config.ts")).toBe('export { default } from "ts-builds/oxlint-functype"\n')
    expect(run("doctor").output).toContain("oxlint.config.ts uses ts-builds/oxlint-functype")
    write("oxlint.config.ts", 'export { default } from "ts-builds/oxlint"\n')
    expect(run("doctor").output).toContain("oxlint.config.ts imports ts-builds/oxlint, which has no functype rules")
  })
})

describe("typecheck", () => {
  const fakeTsc = (name: string, version: string): void => {
    write(`node_modules/${name}/package.json`, JSON.stringify({ version, bin: { tsc: "tsc.cjs" } }))
    write(`node_modules/${name}/tsc.cjs`, `console.log("tsc ${version}")\n`)
  }
  const onPath = (): NodeJS.ProcessEnv => {
    write("bin/tsc", '#!/bin/sh\necho "tsc from PATH"\n')
    chmodSync(join(state.dir, "bin/tsc"), 0o755)
    return { PATH: `${join(state.dir, "bin")}${delimiter}${process.env.PATH}` }
  }

  it("runs the project's own TypeScript, not the 7.1 that npm links as tsc", () => {
    fakeTsc("typescript", "5.9.3")
    expect(runWith(onPath(), "typecheck").output).toContain("tsc 5.9.3")
    write("ts-builds.config.json", JSON.stringify({ validateChain: ["typecheck", "compile"] }))
    expect(runWith(onPath(), "validate").output.match(/tsc 5\.9\.3/g)).toHaveLength(2)
  })

  it("leaves tsc to PATH in a project that lists @typescript/native", () => {
    fakeTsc("typescript", "6.0.3")
    const devDependencies = { "@typescript/native": "npm:typescript@^7.1.2" }
    write("package.json", JSON.stringify({ name: "fixture", devDependencies }))
    expect(runWith(onPath(), "typecheck").output).toContain("tsc from PATH")
  })
})

describe("oxfmt, the default formatter", () => {
  const setUp = (): void => {
    write("package.json", `${JSON.stringify({ name: "fixture", version: "1.0.0", type: "module" }, null, 2)}\n`)
  }

  it("stops when a Prettier style of the project's own sits beside an oxfmt config, until it names its tool", () => {
    setUp()
    write("src/a.ts", "export const a = 1\n")
    write(".git/HEAD", "")
    write(".prettierrc", '{ "semi": true }\n')
    write(".oxfmtrc.json", "{}\n")
    const { status, output } = run("format:check")
    expect(status).toBe(2)
    expect(output).toContain("and an oxfmt config")
    write("ts-builds.config.json", '{ "format": { "tool": "oxfmt" } }\n')
    expect(run("format:check").output).not.toContain("and an oxfmt config")
  })

  it("ignores a Prettier style above the project when the project has an oxfmt config", () => {
    write(".prettierrc", '{ "semi": true }\n')
    write("app/.git/HEAD", "")
    write("app/.oxfmtrc.json", "{}\n")
    write("app/a.ts", "export const a = 1;\n")
    expect(runIn("app", "format:check").output).not.toContain("and an oxfmt config")
  })

  it("formats in ts-builds' style, skips what Prettier skips, and leaves package.json's order alone", () => {
    setUp()
    const pkg = `${JSON.stringify({ version: "1.0.0", name: "fixture" }, null, 2)}\n`
    write("package.json", pkg)
    write("src/a.ts", "export const a = { b: 'c' };\n")
    write("dist/a.js", "var a = 'x';\n")
    write("gen/a.ts", "export const g = 'x';\n")
    write(".prettierignore", "gen\n")
    write("a.toml", "a = 1\n\n\n\nb = 2\n")
    expect(run("format:check").status).toBe(1)
    expect(run("format").status).toBe(0)
    expect(read("src/a.ts")).toBe('export const a = { b: "c" }\n')
    expect(read("dist/a.js")).toBe("var a = 'x';\n")
    expect(read("gen/a.ts")).toBe("export const g = 'x';\n")
    expect(read("a.toml")).toBe("a = 1\n\n\n\nb = 2\n")
    expect(read("package.json")).toBe(pkg)
    expect(run("format:check").status).toBe(0)
  })

  // `ts-builds dev` builds into lib/, so that is skipped as dist/ is. src/lib is source.
  it.each(["oxfmt", "prettier"])("formats src/lib, but not a lib/ build folder, with %s", (tool) => {
    if (tool === "prettier") link("prettier")
    write("ts-builds.config.json", JSON.stringify({ format: { tool } }))
    const folders = ["", "packages/a/", "src/b/"]
    folders.forEach((folder) => {
      write(`${folder}src/lib/x.ts`, "export const a   = 1;\n")
      write(`${folder}lib/x.ts`, "export const a   = 1;\n")
    })
    write("lib/src/lib/x.ts", "export const a   = 1;\n")

    expect(run("format").status).toBe(0)
    folders.forEach((folder) => {
      expect(read(`${folder}src/lib/x.ts`)).toBe("export const a = 1\n")
      expect(read(`${folder}lib/x.ts`)).toBe("export const a   = 1;\n")
    })
    expect(read("lib/src/lib/x.ts")).toBe("export const a   = 1;\n")
  })

  it("uses the project's own oxfmt config", () => {
    setUp()
    write(".oxfmtrc.json", '{ "singleQuote": true, "semi": true }\n')
    write("src/a.ts", 'export const a = "b"\n')
    expect(run("format").status).toBe(0)
    expect(read("src/a.ts")).toBe("export const a = 'b';\n")
  })

  it("stops when the project has a Prettier style oxfmt would ignore, but not for ts-builds' own", () => {
    setUp()
    write("src/a.ts", "export const a = 1\n")
    write(".prettierrc", '{ "singleQuote": true }\n')
    expect(run("format")).toMatchObject({ status: 2, output: expect.stringContaining("--migrate prettier") as string })
    write(".prettierrc", '"ts-builds/prettier"\n')
    expect(run("format").status).toBe(0)
    rmSync(join(state.dir, ".prettierrc"))
    write(
      "prettier.config.mjs",
      'import base from "ts-builds/prettier"\n\nexport default { ...base, singleQuote: true }\n',
    )
    expect(run("format").status).toBe(2)
  })

  it.each([
    ["prettier.config.mjs", 'export { default } from "ts-builds/prettier"\n'],
    ["prettier.config.mjs", '// Shared style.\nimport config from "ts-builds/prettier"\n\nexport default config\n'],
    [
      "prettier.config.cjs",
      '/** @type {import("prettier").Config} */\nmodule.exports = require("ts-builds/prettier")\n',
    ],
    [".prettierrc.yaml", "# Shared style.\nts-builds/prettier\n"],
  ])("formats when %s only passes on ts-builds' style (%j)", (file, content) => {
    setUp()
    write(file, content)
    expect(run("format").status).toBe(0)
  })

  it.each([
    ["stops when it has its own style", "ts-builds/prettier", { singleQuote: true }, 2],
    ["formats when it has ts-builds' style", { singleQuote: true }, "ts-builds/prettier", 0],
    ["formats when its key is false", "ts-builds/prettier", false, 0],
  ])("goes by package.json before .prettierrc, as Prettier does, and %s", (_, rc, key, status) => {
    setUp()
    write(".prettierrc", `${JSON.stringify(rc)}\n`)
    write("package.json", `${JSON.stringify({ name: "fixture", type: "module", prettier: key })}\n`)
    expect(run("format").status).toBe(status)
  })

  it.each([
    ["prettier.config.mjs", 'export { default } from "./ts-builds/prettier"\n'],
    ["prettier.config.mjs", 'import a from "ts-builds/prettier"\nimport b from "./b.mjs"\n\nexport default b\n'],
    ["prettier.config.cjs", 'module.exports = { ...require("ts-builds/prettier"), semi: true }\n'],
  ])("stops when %s does more than pass on ts-builds' style (%j)", (file, content) => {
    setUp()
    write(file, content)
    expect(run("format").status).toBe(2)
  })
})
