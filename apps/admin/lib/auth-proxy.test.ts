import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST as login } from "../app/api/auth/login/route";
import { POST as refresh } from "../app/api/auth/refresh/route";
import { POST as logout } from "../app/api/auth/logout/route";
import { GET as start } from "../app/api/auth/oidc/start/route";
import { GET as callback } from "../app/api/auth/oidc/callback/route";
import { GET as status } from "../app/api/auth/oidc/status/route";
const origin="http://localhost:3000";
const req=(route:string,body?:unknown,cookie="oajs_at=fixture-at; oajs_rt=fixture-rt")=>new NextRequest(origin+route,{method:"POST",headers:{origin,cookie,"content-type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)})});
const get=(route:string,cookie="oajs_oidc=fixture-tx")=>new NextRequest(origin+route,{headers:{cookie}});
const response=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{"content-type":"application/json"}});
let fetchMock:ReturnType<typeof vi.fn>;
beforeEach(()=>{vi.stubEnv("ADMIN_ORIGIN",origin);fetchMock=vi.fn();vi.stubGlobal("fetch",fetchMock);});
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();vi.unstubAllEnvs();});
describe("auth proxy boundaries",()=>{
  it("rejects oversized login and invalid credential shapes before contacting API",async()=>{
    expect((await login(req("/api/auth/login",{email:"a@example.test",password:"x".repeat(17000)}))).status).toBe(413);
    for(const body of [null,[],{email:[],password:"fixture"},{email:"a@example.test",password:{}},{email:"",password:"fixture"}])expect((await login(req("/api/auth/login",body))).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("forwards only bounded credentials and sets safe HttpOnly cookies",async()=>{
    fetchMock.mockResolvedValueOnce(response({accessToken:"fixture-at",refreshToken:"fixture-rt"}));
    const r=await login(req("/api/auth/login",{email:"a@example.test",password:"fixture",realm:"public",ignored:true}));
    expect(r.status).toBe(200);expect(await r.json()).toEqual({ok:true});
    const [,init]=fetchMock.mock.calls[0]!;
    expect(JSON.parse(init.body)).toEqual({email:"a@example.test",password:"fixture",realm:"admin"});
    expect(init.signal).toBeInstanceOf(AbortSignal);expect(init.redirect).toBe("error");
    expect(r.cookies.get("oajs_at")?.httpOnly).toBe(true);expect(r.headers.get("cache-control")).toBe("no-store");
  });
  it("rejects null, malformed, unsafe or oversized success tokens without setting cookies",async()=>{
    for(const data of [null,{accessToken:"",refreshToken:"fixture"},{accessToken:"bad\r\nvalue",refreshToken:"fixture"},{accessToken:"x".repeat(66000),refreshToken:"fixture"},{accessToken:123,refreshToken:"fixture"}]){
      fetchMock.mockResolvedValueOnce(response(data));
      const r=await login(req("/api/auth/login",{email:"a@example.test",password:"fixture"}));expect(r.status).toBe(502);expect(r.headers.get("set-cookie")).toBeNull();
    }
  });
  it("preserves refresh cookies on timeout and hides upstream error details",async()=>{
    const deadline=new AbortController();vi.spyOn(AbortSignal,"timeout").mockReturnValue(deadline.signal);
    fetchMock.mockImplementation((_url,init)=>new Promise((_resolve,reject)=>{if(init.signal.aborted)reject(Error("private"));else init.signal.addEventListener("abort",()=>reject(Error("private")),{once:true});}));
    const pending=refresh(req("/api/auth/refresh"));deadline.abort();
    const r=await pending;expect(r.status).toBe(504);expect(r.headers.get("set-cookie")).toBeNull();expect(await r.text()).not.toContain("private");
  });
  it("caps stalled upstream JSON even after headers arrive",async()=>{
    const deadline=new AbortController();vi.spyOn(AbortSignal,"timeout").mockReturnValue(deadline.signal);
    const cancel=vi.fn();fetchMock.mockResolvedValueOnce(new Response(new ReadableStream({cancel}),{status:200}));
    const pending=refresh(req("/api/auth/refresh"));deadline.abort();
    const r=await pending;expect(r.status).toBe(504);expect(r.headers.get("set-cookie")).toBeNull();expect(cancel).toHaveBeenCalled();
  });
  it("does not expose arbitrary login error payload",async()=>{
    fetchMock.mockResolvedValueOnce(response({message:"internal database fixture"},500));
    const r=await login(req("/api/auth/login",{email:"a@example.test",password:"fixture"}));expect(r.status).toBe(502);expect(await r.text()).not.toContain("internal database fixture");
  });
  it("handles invalid OIDC authorize URL and callback data safely",async()=>{
    for(const authorizeUrl of ["not-url","javascript:alert(1)","https://user:password@example.test"]){
      fetchMock.mockResolvedValueOnce(response({authorizeUrl,transaction:"fixture-tx"}));
      const r=await start(get("/api/auth/oidc/start"));expect(r.headers.get("location")).toBe(origin+"/login?sso_error=1");expect(r.headers.get("cache-control")).toBe("no-store");
    }
    fetchMock.mockResolvedValueOnce(response(null));
    const r=await callback(get("/api/auth/oidc/callback?code=fixture&state=fixture"));expect(r.headers.get("location")).toBe(origin+"/login?sso_error=1");expect(r.cookies.get("oajs_at")).toBeUndefined();
    fetchMock.mockClear();
    await callback(get("/api/auth/oidc/callback?code=a&code=b&state=fixture"));expect(fetchMock).not.toHaveBeenCalled();
  });
  it("uses bounded requests for status and logout and avoids clearing cookies on failure",async()=>{
    fetchMock.mockResolvedValueOnce(response({enabled:true}));expect(await (await status()).json()).toEqual({enabled:true});
    fetchMock.mockResolvedValueOnce(response({},503));const r=await logout(req("/api/auth/logout"));expect(r.status).toBe(502);expect(r.headers.get("set-cookie")).toBeNull();
    expect(fetchMock.mock.calls.every(([,init])=>init.signal instanceof AbortSignal)).toBe(true);
  });
});

describe("session revocation and production cookie attributes",()=>{
  it("uses refresh credential without rotating when access is expired",async()=>{
    fetchMock.mockResolvedValueOnce(response({},401)).mockResolvedValueOnce(response({ok:true}));
    const r=await logout(req("/api/auth/logout"));
    expect(r.status).toBe(200);
    expect(fetchMock.mock.calls.map(c=>String(c[0]).split("/auth/").at(-1))).toEqual(["logout","logout/refresh"]);
    expect(JSON.parse(fetchMock.mock.calls[1]![1].body)).toEqual({refreshToken:"fixture-rt",realm:"admin"});
    expect(r.cookies.get("oajs_at")?.maxAge).toBe(0);
    expect(r.cookies.get("oajs_rt")?.maxAge).toBe(0);
  });
  it("revokes using refresh alone; preserves cookies on unavailable API",async()=>{
    fetchMock.mockResolvedValueOnce(response({},503));
    const r=await logout(req("/api/auth/logout",undefined,"oajs_rt=fixture-rt"));
    expect(r.status).toBe(502);expect(r.headers.get("set-cookie")).toBeNull();
    expect(String(fetchMock.mock.calls[0]![0])).toMatch(/\/auth\/logout\/refresh$/);
  });
  it("clears an absent session without contacting API and rejects foreign origins",async()=>{
    const r=await logout(req("/api/auth/logout",undefined,""));
    expect(r.status).toBe(200);expect(r.cookies.get("oajs_rt")?.maxAge).toBe(0);
    const foreign=new NextRequest(origin+"/api/auth/logout",{method:"POST",headers:{origin:"https://foreign.example.test",cookie:"oajs_rt=fixture-rt"}});
    expect((await logout(foreign)).status).toBe(403);expect(fetchMock).not.toHaveBeenCalled();
  });
  it("sets host-only secure cookies in production on login, refresh and OIDC callback",async()=>{
    vi.stubEnv("NODE_ENV","production");
    const data={accessToken:"fixture-at",refreshToken:"fixture-rt"};
    fetchMock.mockResolvedValueOnce(response(data)).mockResolvedValueOnce(response(data)).mockResolvedValueOnce(response(data)).mockResolvedValueOnce(response({ok:true}));
    const replies=[await login(req("/api/auth/login",{email:"fixture@example.test",password:"fixture"})),await refresh(req("/api/auth/refresh")),await callback(get("/api/auth/oidc/callback?code=fixture&state=fixture")),await logout(req("/api/auth/logout"))];
    for(const r of replies)for(const name of ["oajs_at","oajs_rt"]){
      expect(r.cookies.get(name)).toMatchObject({secure:true,httpOnly:true,sameSite:"lax",path:"/"});
      expect(r.cookies.get(name)?.domain).toBeUndefined();
    }
    expect(replies[2]!.cookies.get("oajs_oidc")).toMatchObject({secure:true,httpOnly:true,path:"/api/auth/oidc",maxAge:0});
    expect(replies[3]!.cookies.get("oajs_rt")?.maxAge).toBe(0);
  });
});
