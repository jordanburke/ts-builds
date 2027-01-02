import { describe, expect, it } from "vitest"

import { missingMembers, typeErrorCounts } from "../src/cli/typecheck-telemetry"

const PLAIN = `a.ts(2,24): error TS2339: Property 'getOrDefault' does not exist on type 'Option<number>'.
  Property 'getOrDefault' does not exist on type 'SomeOf<number>'.
a.ts(2,55): error TS2551: Property 'getOrEls' does not exist on type 'Option<number>'. Did you mean 'getOrElse'?
  Property 'getOrEls' does not exist on type 'SomeOf<number>'.
a.ts(3,47): error TS2339: Property 'isOk' does not exist on type 'Either<string, number>'.
a.ts(5,42): error TS2339: Property 'foo' does not exist on type 'Map<string, number>'.
a.ts(6,63): error TS2339: Property 'b' does not exist on type '{ a: number; }'.
a.ts(7,8): error TS2339: Property 'foo' does not exist on type 'OptionCompanion'.
a.ts(8,41): error TS2339: Property 'getOrElse' does not exist on type 'Promise<Option<number>>'.
a.ts(9,7): error TS2322: Type 'Option<number>' is not assignable to type 'string'.
  Type 'SomeOf<number>' is not assignable to type 'string'.
`

const PRETTY =
  "\u001b[96ma.ts\u001b[0m:\u001b[93m2\u001b[0m:\u001b[93m24\u001b[0m - \u001b[91merror\u001b[0m\u001b[90m TS2339: \u001b[0mProperty 'getOrDefault' does not exist on type 'Option<number>'.\r\n" +
  '\r\n\u001b[7m1\u001b[0m const s = "error TS9999: not one"\r\n'

describe("typeErrorCounts", () => {
  it("counts each error once by code, without its continuation lines", () => {
    expect(typeErrorCounts(PLAIN)).toEqual({ TS2322: 1, TS2339: 6, TS2551: 1 })
  })

  it("reads --pretty output, and ignores the source lines it quotes", () => {
    expect(typeErrorCounts(PRETTY)).toEqual({ TS2339: 1 })
  })

  it("ignores a quoted source line that looks like an error, with or without colors", () => {
    const quoted = `12 // src/old.ts(3,5): error TS2339: Property 'x' does not exist on type 'Option<number>'.\n`
    expect(typeErrorCounts(quoted)).toEqual({})
    expect(typeErrorCounts(quoted.replace("12", "\u001b[7m12\u001b[0m"))).toEqual({})
  })

  it("counts an error with no file, such as a bad option", () => {
    expect(typeErrorCounts("error TS5023: Unknown compiler option '--bogus'.\n")).toEqual({ TS5023: 1 })
  })

  it("is empty for a clean run", () => {
    expect(typeErrorCounts("")).toEqual({})
  })
})

describe("missingMembers", () => {
  it("counts functype types, a companion as its type, and leaves out every other type", () => {
    expect(missingMembers(PLAIN)).toEqual({ Either: 1, Option: 3 })
  })

  it.each([
    ["Option<number>[]", {}],
    ["Option<number> | { q: number; }", {}],
    ["Option<number> | Option<string>", {}],
    ["Option<() => List<number>>", { Option: 1 }],
    ["NoneOf<number>", { Option: 1 }],
    ["UIO<number>", { IO: 1 }],
    ["Ref<number>", { Ref: 1 }],
  ])("counts only a whole functype type: %s", (type, expected) => {
    expect(missingMembers(`a.ts(1,1): error TS2339: Property 'x' does not exist on type '${type}'.\n`)).toEqual(
      expected,
    )
  })

  it("reads --pretty output", () => {
    expect(missingMembers(PRETTY)).toEqual({ Option: 1 })
  })
})
