import { NextRequest, NextResponse } from "next/server";
import { API_URL, isSameOrigin } from "../../../../lib/server-api";
import { TOKEN_COOKIE_AT } from "../../../../lib/tokens";

type RouteContext = { params: Promise<{ path: string[] }> };
const MAX_BODY = 15 * 1024 * 1024;
const BODY_TIMEOUT_MS = 15_000;
const UPSTREAM_TIMEOUT_MS = 30_000;
const MAX_PATH = 2048;
const MAX_QUERY = 32 * 1024;
const safeHeaders = () => new Headers({
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "content-security-policy": "default-src 'none'; sandbox",
  "referrer-policy": "no-referrer"
});
const failure = (status: number, message: string) => NextResponse.json({ message }, { status, headers: safeHeaders() });
class BodyFailure extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}
function readChunk(reader: ReadableStreamDefaultReader<Uint8Array>, signal: AbortSignal): Promise<ReadableStreamReadResult<Uint8Array>> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(new BodyFailure(408, "Request body timed out"));
    if (signal.aborted) { abort(); return; }
    signal.addEventListener("abort", abort, { once: true });
    reader.read().then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}
async function readBody(req: NextRequest, maxBody = MAX_BODY): Promise<ArrayBuffer | undefined> {
  const declared = req.headers.get("content-length");
  let expected: number | undefined;
  if (declared !== null) {
    if (!/^\d+$/.test(declared)) throw new BodyFailure(400, "Invalid content length");
    expected = Number(declared);
    if (expected > maxBody) throw new BodyFailure(413, "Body too large");
    if (!Number.isSafeInteger(expected)) throw new BodyFailure(400, "Invalid content length");
  }
  const reader = req.body?.getReader();
  if (!reader) {
    if (expected !== undefined && expected !== 0) throw new BodyFailure(400, "Content length mismatch");
    return undefined;
  }
  const signal = AbortSignal.any([req.signal, AbortSignal.timeout(BODY_TIMEOUT_MS)]);
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await readChunk(reader, signal);
      if (done) break;
      total += value.byteLength;
      if (total > maxBody) throw new BodyFailure(413, "Body too large");
      if (expected !== undefined && total > expected) throw new BodyFailure(400, "Content length mismatch");
      // Ignore zero-length chunks; bound memory by the byte budget.
      if (value.byteLength) chunks.push(value);
    }
    if (expected !== undefined && total !== expected) throw new BodyFailure(400, "Content length mismatch");
    const data = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { data.set(chunk, offset); offset += chunk.byteLength; }
    return data.buffer;
  } catch (error) {
    void reader.cancel().catch(() => undefined);
    if (error instanceof BodyFailure) throw error;
    throw new BodyFailure(signal.aborted ? 408 : 400, signal.aborted ? "Request body timed out" : "Invalid request body");
  } finally {
    reader.releaseLock();
  }
}
function discard(response: Response) {
  void response.body?.cancel().catch(() => undefined);
  return failure(502, "Unexpected API response");
}
async function proxy(req: NextRequest, context: RouteContext) {
  const { path } = await context.params;
  if (!path.length || path.some(part => !/^[A-Za-z0-9_.@-]+$/.test(part) || part === "." || part === "..")) return failure(400, "Invalid path");
  const route = "/" + path.map(encodeURIComponent).join("/");
  if (route.length > MAX_PATH || req.nextUrl.search.length > MAX_QUERY) return failure(414, "Request URL too long");
  if (!(route.startsWith("/admin/") || route.startsWith("/jobs/") || route === "/auth/me" || route === "/auth/me/realms")) return failure(404, "Route not allowed");
  const readOnly = req.method === "GET" || req.method === "HEAD";
  const assistant = /^\/admin\/ai(?:\/|$)/i.test(route);
  if (assistant && !(
    readOnly && (route === "/admin/ai/status" || route === "/admin/ai/config") ||
    req.method === "PUT" && route === "/admin/ai/config" ||
    req.method === "POST" && route === "/admin/ai/chat"
  )) return failure(404, "Route not allowed");
  if (!readOnly && !isSameOrigin(req)) return failure(403, "Invalid origin");
  const token = req.cookies.get(TOKEN_COOKIE_AT)?.value;
  if (!token) return failure(401, "Session required");
  const headers = new Headers({ authorization: "Bearer " + token });
  const contentType = req.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);
  const init: RequestInit = { method: req.method, headers, cache: "no-store", redirect: "error" };
  if (!readOnly) {
    try { init.body = await readBody(req, assistant ? 64 * 1024 : MAX_BODY); }
    catch (error) {
      if (error instanceof BodyFailure) return failure(error.status, error.message);
      return failure(400, "Invalid request body");
    }
  }
  const deadline = AbortSignal.timeout(UPSTREAM_TIMEOUT_MS);
  init.signal = AbortSignal.any([req.signal, deadline]);
  let response: Response;
  try { response = await fetch(API_URL + route + req.nextUrl.search, init); }
  catch { return deadline.aborted ? failure(504, "API request timed out") : failure(502, "API unavailable"); }

  if (response.status >= 300 && response.status < 400 && response.status !== 304) return discard(response);
  const outgoing = safeHeaders();
  for (const name of ["retry-after", "x-request-id"]) {
    const value = response.headers.get(name);
    if (value) outgoing.set(name, value);
  }
  if ([204, 205, 304].includes(response.status)) return new NextResponse(null, { status: response.status, headers: outgoing });
  const type = response.headers.get("content-type") ?? "";
  const media = type.split(";")[0]?.trim().toLowerCase();
  const isJson = media === "application/json" || /^application\/[a-z0-9!#$&^_.+-]+\+json$/.test(media ?? "");
  const download = readOnly && /^\/admin\/resources\/files\/[^/]+\/download$/.test(route) && response.ok && media === "application/octet-stream";
  if (!isJson && !download) return discard(response);
  outgoing.set("content-type", type);
  if (download) {
    const disposition = response.headers.get("content-disposition");
    outgoing.set("content-disposition", disposition && /^attachment(?:;|$)/i.test(disposition) ? disposition : "attachment");
  }
  return new NextResponse(req.method === "HEAD" ? null : response.body, { status: response.status, headers: outgoing });
}
export const GET = proxy;
export const HEAD = proxy;
export const POST = proxy;
export const PATCH = proxy;
export const PUT = proxy;
export const DELETE = proxy;
