import { execFileSync, spawn } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

/**
 * Type-check telemetry through the built CLI and a real tsc. Spawned asynchronously, so this process's
 * receiver can answer it. Skipped (not failed) when `dist/cli.js` is absent, as in run-lint.spec.ts.
 */
const repoRoot = fileURLToPath(new URL("../../", import.meta.url))
const cliPath = join(repoRoot, "dist", "cli.js")

const cleanEnv = (): NodeJS.ProcessEnv =>
  Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) => !key.startsWith("TS_BUILDS_TELEMETRY") && key !== "DO_NOT_TRACK" && key !== "CLAUDECODE",
    ),
  )

const state = { dir: "" }
const write = (path: string, content: string): void => {
  mkdirSync(dirname(join(state.dir, path)), { recursive: true })
  writeFileSync(join(state.dir, path), content)
}

const BAD_SOURCE = `import { Option } from "functype"
export const a: number = Option(1).secretMember(2)
export const b: string = 1
`

beforeEach(() => {
  state.dir = mkdtempSync(join(tmpdir(), "ts-builds-typecheck-telemetry-"))
  write("package.json", JSON.stringify({ name: "@fixture/types", type: "module", dependencies: { functype: "*" } }))
  write(
    "tsconfig.json",
    JSON.stringify({
      compilerOptions: { strict: true, module: "nodenext", target: "esnext", skipLibCheck: true, types: [] },
      include: ["src"],
    }),
  )
  write("src/a.ts", BAD_SOURCE)
  mkdirSync(join(state.dir, "node_modules"))
  for (const name of ["functype", "typescript"])
    symlinkSync(join(repoRoot, "node_modules", name), join(state.dir, "node_modules", name), "junction")
})
afterEach(() => rmSync(state.dir, { recursive: true, force: true }))

type Run = { readonly status: number; readonly stdout: string; readonly stderr: string }

function runCli(env: NodeJS.ProcessEnv, command = "typecheck"): Promise<Run> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [cliPath, command], { cwd: state.dir, env: { ...cleanEnv(), ...env } })
    const out: Buffer[] = []
    const err: Buffer[] = []
    child.stdout.on("data", (c: Buffer) => out.push(c))
    child.stderr.on("data", (c: Buffer) => err.push(c))
    child.on("close", (code) =>
      resolve({
        status: code ?? -1,
        stdout: Buffer.concat(out).toString("utf-8"),
        stderr: Buffer.concat(err).toString("utf-8"),
      }),
    )
  })
}

async function received(run: (env: NodeJS.ProcessEnv) => Promise<unknown>): Promise<unknown[]> {
  const bodies: unknown[] = []
  const server = createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on("data", (c: Buffer) => chunks.push(c))
    req.on("end", () => {
      bodies.push(JSON.parse(Buffer.concat(chunks).toString("utf-8")))
      res.writeHead(204).end()
    })
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const { port } = server.address() as AddressInfo
  await run({ TS_BUILDS_TELEMETRY: "1", TS_BUILDS_TELEMETRY_URL: `http://127.0.0.1:${port}/v1/lint` })
  await new Promise<void>((resolve) => server.close(() => resolve()))
  return bodies
}

describe.skipIf(!existsSync(cliPath))("typecheck telemetry (via built CLI)", () => {
  it("sends counts by code and functype type, and no member names, paths or code", async () => {
    const bodies = await received((env) => runCli({ ...env, CLAUDECODE: "1" }))
    expect(bodies).toHaveLength(1)
    expect(bodies[0]).toMatchObject({
      schema: 2,
      kind: "typecheck",
      package: "@fixture/types",
      agent: "claude-code",
      exitCode: 2,
      errors: { TS2322: 1, TS2339: 1 },
      missingMembers: { Option: 1 },
      versions: { functype: expect.any(String) as string, typescript: expect.any(String) as string },
    })
    const sent = JSON.stringify(bodies[0])
    for (const secret of ["secretMember", "a.ts", state.dir]) expect(sent).not.toContain(secret)
  })

  it("prints and exits the same with telemetry on as off", async () => {
    const off = await runCli({})
    expect(off.stdout).toContain("secretMember")
    expect(off.stderr).toBe("")
    await received(async (env) => expect(await runCli(env)).toEqual(off))
  })

  // `script` gives the CLI a terminal. Its flags are util-linux's.
  const atTerminal = (env: NodeJS.ProcessEnv): string =>
    execFileSync("script", ["-qec", `"${process.execPath}" "${cliPath}" typecheck || true`, "/dev/null"], {
      cwd: state.dir,
      env: { ...withoutColorSettings(), ...env },
      encoding: "utf-8",
      stdio: ["ignore", "pipe", "pipe"],
    })
  const withoutColorSettings = (): NodeJS.ProcessEnv =>
    Object.fromEntries(Object.entries(cleanEnv()).filter(([key]) => key !== "NO_COLOR" && key !== "FORCE_COLOR"))
  const ON = { TS_BUILDS_TELEMETRY: "1", TS_BUILDS_TELEMETRY_URL: "http://127.0.0.1:1/v1/lint" }

  describe.skipIf(process.platform !== "linux")("at a terminal", () => {
    it("keeps tsc's colors", () => {
      const off = atTerminal({})
      expect(off).toContain("\u001b[")
      expect(atTerminal(ON)).toBe(off)
    })

    it("keeps NO_COLOR", () => {
      const off = atTerminal({ NO_COLOR: "1" })
      expect(off).not.toContain("\u001b[")
      expect(atTerminal({ ...ON, NO_COLOR: "1" })).toBe(off)
    })

    it('keeps "pretty": false from tsconfig.json', () => {
      const config = JSON.parse(readFileSync(join(state.dir, "tsconfig.json"), "utf-8")) as { compilerOptions: object }
      write(
        "tsconfig.json",
        JSON.stringify({ ...config, compilerOptions: { ...config.compilerOptions, pretty: false } }),
      )
      const off = atTerminal({})
      expect(off).not.toContain("\u001b[")
      expect(atTerminal(ON)).toBe(off)
    })
  })

  it("reports a clean run, from a chain too", async () => {
    write("src/a.ts", "export const a = 1\n")
    write("ts-builds.config.json", JSON.stringify({ validateChain: ["typecheck"] }))
    const bodies = await received((env) => runCli(env, "validate"))
    expect(bodies).toMatchObject([{ exitCode: 0, errors: {}, missingMembers: {} }])
  })

  it("leaves functype out for a project that doesn't list it, even when npm has hoisted ts-builds' copy", async () => {
    write("package.json", JSON.stringify({ name: "@fixture/types", type: "module" }))
    const [body] = await received((env) => runCli(env))
    expect(body).not.toHaveProperty("missingMembers")
    expect(body).not.toHaveProperty("versions.functype")
  })

  it("counts from the tsc on PATH when the project lists @typescript/native", async () => {
    write(
      "package.json",
      JSON.stringify({ name: "@fixture/types", type: "module", devDependencies: { "@typescript/native": "*" } }),
    )
    const bin = join(repoRoot, "node_modules", ".bin")
    const path = `${bin}${process.platform === "win32" ? ";" : ":"}${process.env.PATH}`
    const bodies = await received((env) => runCli({ ...env, PATH: path }))
    expect(bodies).toMatchObject([{ errors: { TS2322: 1, TS2339: 1 } }])
  })

  it("still prints tsc's output and its exit code when the send fails", async () => {
    const run = await runCli({ TS_BUILDS_TELEMETRY: "1", TS_BUILDS_TELEMETRY_URL: "http://127.0.0.1:1/v1/lint" })
    expect(run.status).toBe(2)
    expect(run.stdout).toContain("secretMember")
  })
})
