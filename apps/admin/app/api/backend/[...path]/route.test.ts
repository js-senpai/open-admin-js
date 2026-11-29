import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "./route";

const origin="http://localhost:3000";
const ctx=(path:string[])=>({params:Promise.resolve({path})});
const request=(method="GET",headers:Record<string,string>={},body?:BodyInit)=>new NextRequest(origin+"/api/backend/admin/resources/posts?limit=1",{
  method,headers:{origin,cookie:"oajs_at=fixture-at; oajs_rt=fixture-rt",...headers},...(body===undefined?{}:{body,duplex:"half"})
} as unknown as ConstructorParameters<typeof NextRequest>[1]);
const json=()=>new Response(JSON.stringify({ok:true}),{headers:{"content-type":"application/json","set-cookie":"evil=1","retry-after":"2","x-request-id":"fixture"}});
let upstream:ReturnType<typeof vi.fn>;
beforeEach(()=>{vi.stubEnv("ADMIN_ORIGIN",origin);upstream=vi.fn().mockImplementation(json);vi.stubGlobal("fetch",upstream);});
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();vi.unstubAllEnvs();});
describe("authenticated BFF proxy",()=>{
  it("rejects invalid path, denied routes, missing cookie and cross-origin writes before fetch",async()=>{
    expect((await GET(request(),ctx(["admin",".."]))).status).toBe(400);
    expect((await GET(request(),ctx(["store","products"]))).status).toBe(404);
    expect((await GET(request("GET",{cookie:""}),ctx(["admin","resources"]))).status).toBe(401);
    expect((await POST(request("POST",{origin:"https://untrusted.example"},"{}"),ctx(["admin","resources"]))).status).toBe(403);
    expect(upstream).not.toHaveBeenCalled();
  });
  it("fences legacy assistant routes and caps chat body before upstream",async()=>{
    for(const parts of [["admin","ai","conversations"],["admin","ai","artifacts","id","download"],["admin","AI","conversations"]])
      expect((await GET(request(),ctx(parts))).status).toBe(404);
    expect((await POST(request("POST",{},"{}"),ctx(["admin","ai","chat","stream"]))).status).toBe(404);
    expect((await POST(request("POST",{},"x".repeat(64*1024+1)),ctx(["admin","ai","chat"]))).status).toBe(413);
    expect(upstream).not.toHaveBeenCalled();
    expect((await POST(request("POST",{"content-type":"application/json"},'{"message":"hello"}'),ctx(["admin","ai","chat"]))).status).toBe(200);
  });
  it("uses cookie authorization, bounded abort signal and safe headers only",async()=>{
    const result=await POST(request("POST",{"content-type":"application/json",authorization:"Bearer forged","x-forwarded-host":"untrusted.example"},"{}"),ctx(["admin","resources","posts"]));
    expect(await result.json()).toEqual({ok:true});
    const [url,init]=upstream.mock.calls[0]!;
    expect(url).toMatch(/\/admin\/resources\/posts\?limit=1$/);
    expect(init.headers.get("authorization")).toBe("Bearer fixture-at");
    expect(init.headers.get("cookie")).toBeNull();expect(init.headers.get("x-forwarded-host")).toBeNull();
    expect(init.redirect).toBe("error");expect(init.cache).toBe("no-store");expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(result.headers.get("set-cookie")).toBeNull();expect(result.headers.get("cache-control")).toBe("no-store");expect(result.headers.get("content-security-policy")).toContain("sandbox");expect(result.headers.get("retry-after")).toBe("2");
  });
  it("rejects malformed, oversized and mismatched declared lengths",async()=>{
    for(const value of ["-1","1e2","0x10","2, 2","NaN"])expect((await POST(request("POST",{"content-length":value},"{}"),ctx(["admin","resources"]))).status).toBe(400);
    expect((await POST(request("POST",{"content-length":String(15*1024*1024+1)},"{}"),ctx(["admin","resources"]))).status).toBe(413);
    expect((await POST(request("POST",{"content-length":"1"},"{}"),ctx(["admin","resources"]))).status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });
  it("bounds streamed bytes without content-length and cancels the reader",async()=>{
    const cancel=vi.fn();const stream=new ReadableStream<Uint8Array>({start(c){c.enqueue(new Uint8Array(15*1024*1024+1));},cancel});
    expect((await POST(request("POST",{},stream),ctx(["admin","resources"]))).status).toBe(413);
    expect(cancel).toHaveBeenCalled();expect(upstream).not.toHaveBeenCalled();
  });
  it("bounds stalled request body and cancels without upstream",async()=>{
    const deadline=new AbortController();vi.spyOn(AbortSignal,"timeout").mockReturnValue(deadline.signal);
    const cancel=vi.fn();const stream=new ReadableStream<Uint8Array>({cancel});
    const pending=POST(request("POST",{},stream),ctx(["admin","resources"]));
    deadline.abort();
    expect((await pending).status).toBe(408);expect(cancel).toHaveBeenCalled();expect(upstream).not.toHaveBeenCalled();
  });
  it("returns sanitized 504 for upstream deadline and 502 for transport errors",async()=>{
    const deadline=new AbortController();vi.spyOn(AbortSignal,"timeout").mockReturnValue(deadline.signal);
    upstream.mockImplementation((_url,init)=>new Promise((_resolve,reject)=>{if(init.signal.aborted)reject(Error("fixture timeout"));else init.signal.addEventListener("abort",()=>reject(Error("fixture timeout")),{once:true});}));
    const pending=GET(request(),ctx(["admin","resources"]));deadline.abort();expect((await pending).status).toBe(504);
    vi.restoreAllMocks();upstream.mockRejectedValueOnce(Error("private backend address"));
    const failure=await GET(request(),ctx(["admin","resources"]));expect(failure.status).toBe(502);expect(await failure.text()).not.toContain("private backend");
  });
  it("rejects active HTML, unexpected binary media and redirects",async()=>{
    for(const response of [new Response("<script>fixture</script>",{headers:{"content-type":"text/html"}}),new Response("fixture",{headers:{"content-type":"application/octet-stream"}}),new Response(null,{status:302,headers:{location:"https://untrusted.example"}})]){
      upstream.mockResolvedValueOnce(response);
      const result=await GET(request(),ctx(["admin","resources"]));expect(result.status).toBe(502);expect(result.headers.get("location")).toBeNull();
    }
  });
  it("preserves authorized file downloads and JSON errors",async()=>{
    upstream.mockResolvedValueOnce(new Response("fixture",{headers:{"content-type":"application/octet-stream","content-disposition":"attachment; filename=fixture.txt"}}));
    const download=await GET(request(),ctx(["admin","resources","files","id","download"]));expect(download.status).toBe(200);expect(await download.text()).toBe("fixture");expect(download.headers.get("content-disposition")).toContain("attachment");
    upstream.mockResolvedValueOnce(new Response('{"message":"denied"}',{status:403,headers:{"content-type":"application/problem+json"}}));
    expect((await GET(request(),ctx(["admin","resources"]))).status).toBe(403);
  });
  it("supports empty responses without constructing a forbidden response body",async()=>{
    upstream.mockResolvedValueOnce(new Response(null,{status:204}));expect((await GET(request(),ctx(["admin","resources"]))).status).toBe(204);
  });
});
