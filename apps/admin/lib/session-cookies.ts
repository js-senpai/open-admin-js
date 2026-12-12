/** Host-only cookie options shared by all admin session endpoints. */
export function sessionCookieOptions(maxAge: number, path = "/", production = process.env.NODE_ENV === "production") {
  return { path, maxAge, httpOnly: true, sameSite: "lax" as const, secure: production };
}
