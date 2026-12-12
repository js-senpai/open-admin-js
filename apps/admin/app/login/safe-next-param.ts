const DEFAULT_PATH = "/dashboard";
const ORIGIN = "https://admin.invalid";

export function safeNextParam(raw: string | null): string {
  if (!raw || raw.length > 4096 || !raw.startsWith("/") || raw.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(raw)) return DEFAULT_PATH;
  const path = raw.split(/[?#]/, 1)[0]!;
  try {
    // Reject encoded separators/percent, dot segments and control characters before URL normalization.
    if (/%(?:2f|5c|25|0[0-9a-f]|1[0-9a-f]|7f)/i.test(path)) return DEFAULT_PATH;
    const decoded = decodeURIComponent(path);
    if (decoded.split("/").some(part => part === "." || part === "..")) return DEFAULT_PATH;
    if (/^\/(?:login|api|_next)(?:\/|$)/i.test(decoded)) return DEFAULT_PATH;
    const url = new URL(raw, ORIGIN);
    if (url.origin !== ORIGIN) return DEFAULT_PATH;
    return raw;
  } catch {
    return DEFAULT_PATH;
  }
}
