import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { publicIPv4, SafeAiService } from "./safe-ai.service";

const { lookup, request } = vi.hoisted(() => ({ lookup: vi.fn(), request: vi.fn() }));
vi.mock("node:dns/promises", () => ({ lookup }));
vi.mock("node:https", () => ({ request }));

const answer = JSON.stringify({ choices: [{ message: { content: "Documentation answer" } }] });

function transport(body = answer, status = 200, event = "end", stall = false) {
  const req = Object.assign(new EventEmitter(), {
    destroy: vi.fn(), end: vi.fn()
  });
  const res = Object.assign(new EventEmitter(), { statusCode: status, complete: event === "end", destroy: vi.fn(), resume: vi.fn() });
  request.mockImplementation((_options, callback) => {
    req.end.mockImplementation(() => { if (stall) return; queueMicrotask(() => {
      callback(res);
      res.emit("data", Buffer.from(body));
      res.emit(event);
    }); });
    return req;
  });
  return req;
}

describe("AI egress", () => {
  beforeEach(() => {
    vi.stubEnv("OPENADMIN_AI_ENABLED", "1");
    vi.stubEnv("OPENAI_API_KEY", "private-test-credential");
    vi.stubEnv("OPENADMIN_AI_MODEL", "gpt-4o-mini");
    lookup.mockReset().mockResolvedValue([{ address: "8.8.8.8", family: 4 }]);
    request.mockReset();
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

  it("rejects private, special-use and non-IPv4 addresses", () => {
    for (const ip of ["127.0.0.1","169.254.169.254","10.0.0.1","172.16.0.1","192.168.1.1","100.64.0.1","192.0.2.2","::1","::ffff:127.0.0.1"])
      expect(publicIPv4(ip)).toBe(false);
    expect(publicIPv4("8.8.8.8")).toBe(true);
  });
  it("is disabled without explicit opt-in and rejects invalid input without I/O", async () => {
    vi.stubEnv("OPENADMIN_AI_ENABLED", "0");
    await expect(new SafeAiService().chat("hello")).rejects.toThrow("AI is disabled");
    vi.stubEnv("OPENADMIN_AI_ENABLED", "1");
    for (const input of ["", " ", "a".repeat(8001), {}, null])
      await expect(new SafeAiService().chat(input)).rejects.toThrow("Message must contain");
    expect(lookup).not.toHaveBeenCalled();
  });
  it("pins the address and TLS identity without tools or redirects", async () => {
    const req = transport();
    expect(await new SafeAiService().chat("hello")).toEqual({ reply:"Documentation answer", actionResult:null, requiresConfirmation:false });
    const options = request.mock.calls[0]![0];
    expect(options).toMatchObject({ hostname:"8.8.8.8", servername:"api.openai.com", path:"/v1/chat/completions", method:"POST", agent:false, rejectUnauthorized:true });
    expect(typeof options.checkServerIdentity).toBe("function");
    expect(options.checkServerIdentity("8.8.8.8", {subjectaltname:"DNS:api.openai.com"})).toBeUndefined();
    expect(options.checkServerIdentity("8.8.8.8", {subjectaltname:"DNS:untrusted.example"})).toBeInstanceOf(Error);
    const body = JSON.parse(req.end.mock.calls[0]![0]);
    expect(Object.keys(body).sort()).toEqual(["max_completion_tokens","messages","model"]);
    expect(body.messages.map((m: { role:string }) => m.role)).toEqual(["system","user"]);
  });
  it("rejects mixed public/private DNS responses before connecting", async () => {
    lookup.mockResolvedValue([{address:"8.8.8.8"},{address:"127.0.0.1"}]);
    await expect(new SafeAiService().chat("hello")).rejects.toThrow("AI provider unavailable");
    expect(request).not.toHaveBeenCalled();
  });
  it("sanitizes DNS failures without opening a socket", async () => {
    lookup.mockRejectedValue(new Error("private resolver details"));
    await expect(new SafeAiService().chat("hello")).rejects.toThrow("AI provider unavailable");
    expect(request).not.toHaveBeenCalled();
  });
  it("rejects blank credentials and invalid model configuration before I/O", async () => {
    vi.stubEnv("OPENAI_API_KEY", "   ");
    const ai = new SafeAiService();
    expect(ai.config().credentialConfigured).toBe(false);
    await expect(ai.chat("hello")).rejects.toThrow("AI is disabled");
    vi.stubEnv("OPENAI_API_KEY", "private-test-credential");
    vi.stubEnv("OPENADMIN_AI_MODEL", "https://untrusted.example");
    await expect(ai.chat("hello")).rejects.toThrow("Invalid model configuration");
    expect(lookup).not.toHaveBeenCalled();
  });
  it("bounds DNS and ignores a resolution after the deadline", async () => {
    vi.useFakeTimers();
    let resolve!: (value: unknown) => void;
    lookup.mockImplementation(() => new Promise(r => { resolve = r; }));
    const result = expect(new SafeAiService().chat("hello")).rejects.toThrow("AI provider unavailable");
    await vi.advanceTimersByTimeAsync(25_001);
    await result;
    resolve([{address:"8.8.8.8"}]);
    await Promise.resolve();
    expect(request).not.toHaveBeenCalled();
  });
  it.each([
    ["invalid JSON", "{", 200, "end"],
    ["empty content", JSON.stringify({choices:[{message:{content:" "}}]}), 200, "end"],
    ["multiple choices", JSON.stringify({choices:[{message:{content:"x"}},{message:{content:"y"}}]}), 200, "end"],
    ["text budget", JSON.stringify({choices:[{message:{content:"x".repeat(65537)}}]}), 200, "end"],
    ["tool call", JSON.stringify({choices:[{message:{content:"x",tool_calls:[{}]}}]}), 200, "end"],
    ["function call", JSON.stringify({choices:[{message:{content:"x",function_call:{}}}]}), 200, "end"],
    ["credential reflection", JSON.stringify({choices:[{message:{content:"private-test-credential"}}]}), 200, "end"],
    ["oversize", "x".repeat(1024*1024+1), 200, "end"],
    ["redirect", answer, 302, "end"],
    ["truncation", answer, 200, "aborted"]
  ] as const)("rejects %s with generic error", async (_label, body, status, event) => {
    transport(body, status, event);
    await expect(new SafeAiService().chat("hello")).rejects.toThrow("AI provider unavailable");
  });
  it("destroys a request that never responds at the global deadline", async () => {
    vi.useFakeTimers();
    const req = transport(answer, 200, "end", true);
    const result = expect(new SafeAiService().chat("hello")).rejects.toThrow("AI provider unavailable");
    await vi.advanceTimersByTimeAsync(0);
    expect(req.end).toHaveBeenCalledOnce();
    expect(req.destroy).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(24_999);
    expect(req.destroy).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await result;
    expect(req.destroy).toHaveBeenCalledOnce();
  });
});
