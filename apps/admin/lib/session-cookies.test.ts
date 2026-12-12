import { describe, expect, it } from "vitest";
import { sessionCookieOptions } from "./session-cookies";

describe("session cookie attributes", () => {
  it("keeps all production session cookies host-only and secure", () => {
    for (const age of [900, 604800, 0]) {
      expect(sessionCookieOptions(age, "/", true)).toEqual({path:"/",maxAge:age,httpOnly:true,sameSite:"lax",secure:true});
    }
  });
  it("preserves the narrower OIDC transaction path on creation and removal", () => {
    for (const age of [600, 0]) {
      expect(sessionCookieOptions(age, "/api/auth/oidc", true)).toEqual({path:"/api/auth/oidc",maxAge:age,httpOnly:true,sameSite:"lax",secure:true});
    }
  });
  it("permits local development HTTP without weakening other flags", () => {
    expect(sessionCookieOptions(900, "/", false)).toEqual({path:"/",maxAge:900,httpOnly:true,sameSite:"lax",secure:false});
  });
});
