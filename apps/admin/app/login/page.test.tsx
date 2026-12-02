import { describe, expect, it } from "vitest";
import { safeNextParam } from "./safe-next-param";

describe("login safeNextParam", () => {
  it("defaults to dashboard for empty values", () => {
    expect(safeNextParam(null)).toBe("/dashboard");
    expect(safeNextParam("")).toBe("/dashboard");
  });

  it("rejects protocol-relative values", () => {
    expect(safeNextParam("//evil.example")).toBe("/dashboard");
  });

  it("accepts internal paths", () => {
    expect(safeNextParam("/dashboard")).toBe("/dashboard");
    expect(safeNextParam("/resources/posts")).toBe("/resources/posts");
  });
});

it("rejects ambiguous paths and auth/internal routes",()=>{
  for(const raw of ["/\\evil.test","/%2fexample.test","/%5cexample.test","/%252fexample.test","/a/../login","/%2e%2e/x","/login?x=1","/API/auth/logout","/%61pi/foo","/a\n","/a%00","/%zz","/"+ "x".repeat(4096)]) expect(safeNextParam(raw)).toBe("/dashboard");
});
it("preserves valid encoded paths and queries",()=>{
  for(const raw of ["/resources/posts/a%20b?tab=one#title","/resources/%E2%82%AC","/resources/posts?q=https%3A%2F%2Fexample.test"]) expect(safeNextParam(raw)).toBe(raw);
});
