import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { pluginFunctypeMajor, rangeAllowsMajor } from "../src/cli/functype-target"

const cliPath = join(__dirname, "..", "dist", "cli.js")

const BASE = `import baseConfig from "ts-builds/eslint"\n\nexport default [...baseConfig]\n`
const FUNCTYPE = `import functypeConfig from "ts-builds/eslint-functype"\n\nexport default [...functypeConfig]\n`

let dir: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ts-builds-functype-"))
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

function write(path: string, content: string | object): void {
  const file = join(dir, path)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, typeof content === "string" ? content : JSON.stringify(content))
}

const writePackage = (fields: object = {}, at = "."): void =>
  write(join(at, "package.json"), { name: "fixture", version: "1.0.0", files: [], ...fields })

/** An installed ts-builds with its own nested plugin, as pnpm links it. */
function installTsBuilds(version: string, functypeRange: string, plugin: string): void {
  write("node_modules/ts-builds/package.json", {
    name: "ts-builds",
    version,
    dependencies: { functype: functypeRange },
  })
  write("node_modules/ts-builds/node_modules/eslint-plugin-functype/package.json", {
    name: "eslint-plugin-functype",
    version: plugin,
  })
}
const installTsBuilds4 = (): void => installTsBuilds("4.7.0", "^1.27.0", "2.127.0")
const installTsBuilds5 = (): void => installTsBuilds("5.0.0", "^2.0.0", "2.206.0")

/** Runs the built CLI with an empty PATH, so doctor's release-age probe can't run pnpm. */
function run(args: string[], at = "."): { status: number | null; output: string } {
  const result = spawnSync(process.execPath, [cliPath, ...args], {
    cwd: join(dir, at),
    encoding: "utf-8",
    env: { ...process.env, PATH: join(dir, "no-such-bin") },
  })
  return { status: result.status, output: `${result.stdout}${result.stderr}` }
}

const useEslint = (at = "."): void => write(join(at, "ts-builds.config.json"), { lint: { tool: "eslint" } })

describe('ts-builds init: lint.tool "eslint"', () => {
  beforeEach(() => useEslint())

  it("scaffolds eslint.config.mjs with the functype preset when there is no config", () => {
    const { status, output } = run(["init"])
    expect(status).toBe(0)
    expect(output).toContain("Created eslint.config.mjs")
    expect(readFileSync(join(dir, "eslint.config.mjs"), "utf-8")).toBe(FUNCTYPE)
  })

  it("says what a new config still needs: functype and a tsconfig.json", () => {
    const bare = run(["init"]).output
    expect(bare).toContain("pnpm add functype")
    expect(bare).toContain("tsconfig.json")

    rmSync(join(dir, "eslint.config.mjs"))
    writePackage({ dependencies: { functype: "^2.6.0" } })
    write("tsconfig.json", {})
    const ready = run(["init"]).output
    expect(ready).toContain("Created eslint.config.mjs")
    expect(ready).not.toContain("pnpm add functype")
    expect(ready).not.toContain("tsconfig.json")
  })

  it.each(["js", "mjs", "cjs", "ts", "mts", "cts"])("leaves an existing eslint.config.%s untouched", (ext) => {
    const name = `eslint.config.${ext}`
    write(name, BASE)
    run(["init"])
    expect(readFileSync(join(dir, name), "utf-8")).toBe(BASE)
    if (ext !== "mjs") expect(existsSync(join(dir, "eslint.config.mjs"))).toBe(false)
  })

  it("notes a base-only config when functype is a dependency", () => {
    writePackage({ dependencies: { functype: "^2.6.0" } })
    write("eslint.config.js", BASE)
    const { status, output } = run(["init"])
    expect(status).toBe(0)
    expect(output).toContain("eslint.config.js uses ts-builds/eslint")
    expect(output).toContain("ts-builds/eslint-functype")
  })

  it("says nothing about the preset when functype is not a dependency", () => {
    writePackage()
    write("eslint.config.js", BASE)
    expect(run(["init"]).output).not.toContain("eslint-functype")
  })

  it("does not shadow the workspace root's config from a package", () => {
    write("pnpm-workspace.yaml", "packages:\n  - packages/*\n")
    write("eslint.config.mjs", FUNCTYPE)
    writePackage({}, "packages/a")
    run(["init"], "packages/a")
    expect(existsSync(join(dir, "packages/a/eslint.config.mjs"))).toBe(false)
  })

  it("scaffolds when the only config above is outside any workspace", () => {
    write("eslint.config.mjs", BASE)
    writePackage({}, "project")
    useEslint("project")
    run(["init"], "project")
    expect(readFileSync(join(dir, "project/eslint.config.mjs"), "utf-8")).toBe(FUNCTYPE)
  })
})

describe("ts-builds init: the default", () => {
  it("scaffolds oxlint.config.ts, and says an ESLint config is no longer read", () => {
    write("eslint.config.mjs", BASE)
    const { status, output } = run(["init"])
    expect(status).toBe(0)
    expect(readFileSync(join(dir, "oxlint.config.ts"), "utf-8")).toBe(
      'export { default } from "ts-builds/oxlint-functype"\n',
    )
    expect(output).toContain("eslint.config.mjs is no longer read")
    expect(output).toContain('"tool": "eslint"')
    expect(run(["init"]).output).not.toContain("no longer read")
  })

  it("scaffolds only oxlint.config.ts in a new project", () => {
    expect(run(["init"]).output).not.toContain("no longer read")
    expect(existsSync(join(dir, "oxlint.config.ts"))).toBe(true)
    expect(existsSync(join(dir, "eslint.config.mjs"))).toBe(false)
  })
})

describe("ts-builds config: maxWarnings", () => {
  it("writes lint.maxWarnings 0", () => {
    expect(run(["config"]).status).toBe(0)
    expect(JSON.parse(readFileSync(join(dir, "ts-builds.config.json"), "utf-8"))).toEqual({
      srcDir: "./src",
      lint: { maxWarnings: 0 },
      validateChain: ["format", "lint", "typecheck", "test", "build"],
    })
  })
})

describe("ts-builds doctor: preset check", () => {
  beforeEach(() => {
    installTsBuilds5()
    useEslint()
    useEslint("packages/a")
  })

  it.each(["dependencies", "peerDependencies"])(
    "fails when functype is in %s and only the base preset is used",
    (f) => {
      writePackage({ [f]: { functype: "^2.6.0" } })
      write("eslint.config.mjs", BASE)
      const { status, output } = run(["doctor"])
      expect(status).toBe(1)
      expect(output).toContain("x eslint.config.mjs imports ts-builds/eslint")
      expect(output).toContain(`Fix: import "ts-builds/eslint-functype"`)
      expect(output).toContain("1 error(s)")
    },
  )

  it("passes a functype repo on the functype preset", () => {
    writePackage({ dependencies: { functype: "^2.6.0" } })
    write("eslint.config.mjs", FUNCTYPE)
    const { status, output } = run(["doctor"])
    expect(output).toContain("+ eslint.config.mjs uses ts-builds/eslint-functype")
    expect(status).toBe(0)
  })

  it("passes when both presets are imported", () => {
    writePackage({ dependencies: { functype: "^2.6.0" } })
    write("eslint.config.mjs", `import base from "ts-builds/eslint"\n${FUNCTYPE}`)
    expect(run(["doctor"]).status).toBe(0)
  })

  it("passes a non-functype repo on the base preset", () => {
    writePackage({ devDependencies: { functype: "^1.0.0" } })
    write("eslint.config.mjs", BASE)
    const { status, output } = run(["doctor"])
    expect(status).toBe(0)
    expect(output).not.toContain("Checking functype")
  })

  it("ignores a functype preset that is only mentioned in a comment", () => {
    writePackage({ dependencies: { functype: "^2.6.0" } })
    write("eslint.config.mjs", `// import x from "ts-builds/eslint-functype"\n${BASE}`)
    expect(run(["doctor"]).status).toBe(1)
  })

  it("reads require() in a CommonJS config", () => {
    writePackage({ dependencies: { functype: "^2.6.0" } })
    write("eslint.config.cjs", `module.exports = [...require("ts-builds/eslint").default]\n`)
    expect(run(["doctor"]).status).toBe(1)
  })

  it("follows relative imports to the preset", () => {
    writePackage({ dependencies: { functype: "^2.6.0" } })
    write("eslint.config.mjs", `import base from "ts-builds/eslint"\nexport { default } from "./lint/shared.mjs"\n`)
    write("lint/shared.mjs", `import self from "../eslint.config.mjs"\n${FUNCTYPE}`)
    expect(run(["doctor"]).status).toBe(0)
  })

  it.each(["shared.mjs", "shared.ts", "shared/index.js"])("follows an extensionless import to %s", (file) => {
    writePackage({ dependencies: { functype: "^2.6.0" } })
    write("eslint.config.ts", `import base from "ts-builds/eslint"\nimport shared from "./shared"\n`)
    write(file, FUNCTYPE)
    expect(run(["doctor"]).status).toBe(0)
  })

  it("passes the base preset with eslint-plugin-functype added by hand", () => {
    writePackage({ dependencies: { functype: "^2.6.0" } })
    write("eslint.config.mjs", `import functype from "eslint-plugin-functype"\n${BASE}`)
    const { status, output } = run(["doctor"])
    expect(output).toContain("+ eslint.config.mjs uses eslint-plugin-functype")
    expect(status).toBe(0)
  })

  it("checks the root config ESLint uses for a workspace package", () => {
    write("pnpm-workspace.yaml", "packages:\n  - packages/*\n")
    write("eslint.config.mjs", BASE)
    writePackage({ dependencies: { functype: "^2.6.0" } }, "packages/a")
    const { status, output } = run(["doctor"], "packages/a")
    expect(status).toBe(1)
    expect(output).toContain("x ../../eslint.config.mjs imports ts-builds/eslint")
  })

  it("looks for an Oxlint config by default", () => {
    rmSync(join(dir, "ts-builds.config.json"))
    writePackage({ dependencies: { functype: "^2.6.0" } })
    write("eslint.config.mjs", FUNCTYPE)
    expect(run(["doctor"]).output).toContain("! No oxlint.config.ts found")
  })

  it("warns when a functype repo has no ESLint config", () => {
    writePackage({ dependencies: { functype: "^2.6.0" } })
    const { status, output } = run(["doctor"])
    expect(status).toBe(0)
    expect(output).toContain("! No eslint.config.* found")
  })
})

describe("ts-builds doctor: functype major check", () => {
  beforeEach(() => write("eslint.config.mjs", FUNCTYPE))

  it("fails functype 2 on an installed ts-builds 4", () => {
    writePackage({ dependencies: { functype: "^2.6.0" } })
    installTsBuilds4()
    const { status, output } = run(["doctor"])
    expect(status).toBe(1)
    expect(output).toContain(`x functype "^2.6.0" in dependencies`)
    expect(output).toContain("ts-builds 4.7.0 targets functype 1")
    expect(output).toContain("eslint-plugin-functype 2.127.0 targets functype 1")
    expect(output).toContain("ts-builds@^5.0.0")
    expect(output).toContain("1 error(s)")
  })

  it("fails functype 1 on ts-builds 5, pointing at 4.8", () => {
    writePackage({ peerDependencies: { functype: "^1.27.0" } })
    installTsBuilds5()
    const { status, output } = run(["doctor"])
    expect(status).toBe(1)
    expect(output).toContain("ts-builds@^4.8.1")
  })

  it("fails functype 1 on ts-builds 4.7 whose open range pulled in the functype 2 plugin", () => {
    writePackage({ dependencies: { functype: "^1.27.0" } })
    installTsBuilds("4.7.0", "^1.27.0", "2.206.0")
    const { status, output } = run(["doctor"])
    expect(status).toBe(1)
    expect(output).toContain("eslint-plugin-functype 2.206.0 targets functype 2")
    expect(output).not.toContain("ts-builds 4.7.0 targets")
  })

  it("checks a plugin the project installs itself", () => {
    writePackage({ dependencies: { functype: "^2.6.0" } })
    installTsBuilds5()
    write("node_modules/eslint-plugin-functype/package.json", { version: "2.127.0" })
    expect(run(["doctor"]).status).toBe(1)
  })

  it("passes matching majors, and a peer range that includes the target", () => {
    writePackage({ dependencies: { functype: "^2.6.0" }, peerDependencies: { functype: "^1.27.0 || ^2.0.0" } })
    installTsBuilds5()
    const { status, output } = run(["doctor"])
    expect(output).toContain(`+ functype "^2.6.0" matches ts-builds 5.0.0`)
    expect(status).toBe(0)
  })

  it.each(["catalog:", "workspace:*", "*"])("uses the installed functype for the range %s", (range) => {
    writePackage({ dependencies: { functype: range } })
    installTsBuilds4()
    write("node_modules/functype/package.json", { version: "2.6.0" })
    expect(run(["doctor"]).status).toBe(1)
    write("node_modules/functype/package.json", { version: "1.27.0" })
    expect(run(["doctor"]).status).toBe(0)
  })

  it("warns instead of passing when nothing is installed to compare", () => {
    writePackage({ dependencies: { functype: "^2.6.0" } })
    const { status, output } = run(["doctor"])
    expect(status).toBe(0)
    expect(output).toContain("! Could not check the functype major")
  })
})

describe("rangeAllowsMajor", () => {
  it.each([
    ["^2.6.0", 2, true],
    ["^2.6.0", 1, false],
    ["~1.27", 1, true],
    ["2", 2, true],
    ["2.x", 1, false],
    ["v2.0.0-next.1", 2, true],
    [">=1.0.0", 2, true],
    [">= 2.0.0", 1, false],
    [">1", 1, false],
    [">1.5.0", 1, true],
    ["<2", 2, false],
    ["<2.0.0", 2, false],
    ["<2.1.0", 2, true],
    ["<=2", 2, true],
    [">=1.27.0 <3", 2, true],
    [">=1.27.0 <2.0.0", 2, false],
    ["1.0.0 - 2.5.0", 2, true],
    ["1.0.0 - 1.9.0", 2, false],
    ["^1.0.0 || ^2.0.0", 2, true],
  ])("%s with major %i is %s", (range, major, expected) => {
    expect(rangeAllowsMajor(range, major).orNull()).toBe(expected)
  })

  it.each(["*", "", "latest", "catalog:", "workspace:^", "npm:functype@^2.0.0", "^1.0.0 || latest"])(
    "can't tell from %j",
    (range) => {
      expect(rangeAllowsMajor(range, 2).isEmpty).toBe(true)
    },
  )
})

describe("pluginFunctypeMajor", () => {
  it.each([
    ["2.127.0", 1],
    ["2.199.9", 1],
    ["2.200.0", 2],
    ["2.206.0", 2],
    ["3.0.0", null],
  ])("eslint-plugin-functype %s targets functype %s", (version, major) => {
    expect(pluginFunctypeMajor(version).orNull()).toBe(major)
  })
})
