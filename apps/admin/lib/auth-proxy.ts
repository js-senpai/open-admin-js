import { NextRequest, NextResponse } from "next/server";
import { API_URL } from "./server-api";
export const authHeaders = { "cache-control": "no-store", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff" };
export const authJson = (data: Record<string, unknown>, status = 200, extra: Record<string,string> = {}) => NextResponse.json(data,{status,headers:{...authHeaders,...extra}});
export class AuthProxyFailure extends Error {
  constructor(readonly status: number) { super("Authentication request failed"); }
}
const MAX_LOGIN = 16 * 1024;
const MAX_RESPONSE = 64 * 1024;
async function boundedJson(body: ReadableStream<Uint8Array> | null, signal: AbortSignal, limit: number, invalid: number, oversized: number, timeout: number): Promise<Record<string,unknown>> {
  const reader=body?.getReader();
  if(!reader)throw new AuthProxyFailure(invalid);
  const bytes=new Uint8Array(limit);
  let length=0;
  try {
    for(;;){
      const chunk=await new Promise<ReadableStreamReadResult<Uint8Array>>((resolve,reject)=>{
        const abort=()=>reject(new AuthProxyFailure(timeout));
        if(signal.aborted){abort();return;}
        signal.addEventListener("abort",abort,{once:true});
        reader.read().then(resolve,reject).finally(()=>signal.removeEventListener("abort",abort));
      });
      if(chunk.done)break;
      if(length+chunk.value.byteLength>limit)throw new AuthProxyFailure(oversized);
      bytes.set(chunk.value,length);length+=chunk.value.byteLength;
    }
    const data:unknown=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes.subarray(0,length)));
    if(!data||typeof data!=="object"||Array.isArray(data))throw new AuthProxyFailure(invalid);
    return data as Record<string,unknown>;
  } catch(error) {
    void reader.cancel().catch(()=>undefined);
    if(error instanceof AuthProxyFailure)throw error;
    throw new AuthProxyFailure(signal.aborted?timeout:invalid);
  } finally {reader.releaseLock();}
}
export async function readLogin(req:NextRequest){
  const declared=req.headers.get("content-length");
  if(declared!==null){
    if(!/^\d+$/.test(declared))throw new AuthProxyFailure(400);
    if(Number(declared)>MAX_LOGIN)throw new AuthProxyFailure(413);
  }
  if(req.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase()!=="application/json")throw new AuthProxyFailure(400);
  const data=await boundedJson(req.body,AbortSignal.any([req.signal,AbortSignal.timeout(15000)]),MAX_LOGIN,400,413,408);
  if(typeof data.email!=="string"||!data.email.trim()||data.email.length>320||typeof data.password!=="string"||!data.password||data.password.length>4096)throw new AuthProxyFailure(400);
  return {email:data.email,password:data.password,realm:"admin"};
}
type AuthEndpoint="/auth/login"|"/auth/logout"|"/auth/logout/refresh"|"/auth/refresh"|"/auth/sso/oidc/start"|"/auth/sso/oidc/exchange"|"/auth/sso/oidc/status";
export async function authUpstream(path:AuthEndpoint,init:RequestInit={},requestSignal?:AbortSignal,parse=true){
  const deadline=AbortSignal.timeout(30000);
  const signal=requestSignal?AbortSignal.any([requestSignal,deadline]):deadline;
  let response:Response;
  try{response=await fetch(API_URL+path,{...init,cache:"no-store",redirect:"error",signal});}
  catch{throw new AuthProxyFailure(deadline.aborted?504:502);}
  if(!response.ok||!parse){
    void response.body?.cancel().catch(()=>undefined);
    return {status:response.status,ok:response.ok,data:{} as Record<string,unknown>,retryAfter:response.headers.get("retry-after")};
  }
  const declared=response.headers.get("content-length");
  if(declared!==null&&Number(declared)>MAX_RESPONSE){void response.body?.cancel().catch(()=>undefined);throw new AuthProxyFailure(502);}
  const data=await boundedJson(response.body,signal,MAX_RESPONSE,502,502,504);
  return {status:response.status,ok:true,data,retryAfter:response.headers.get("retry-after")};
}
export function safeToken(value:unknown):value is string {
  return typeof value==="string"&&/^[A-Za-z0-9._~+\/=-]{1,3800}$/.test(value);
}
export function authFailure(error:unknown,message="Authentication service temporarily unavailable"){
  const status=error instanceof AuthProxyFailure?error.status:502;
  return authJson({message:status===413?"Request body too large":status===408?"Request body timed out":status===400?"Invalid request body":message},status);
}
export function authStatus(status:number){return [400,401,403,429].includes(status)?status:502;}
export function authRedirect(url:URL){
  const response=NextResponse.redirect(url);
  for(const [key,value] of Object.entries(authHeaders))response.headers.set(key,value);
  return response;
}
export function adminOrigin(req:NextRequest){
  return (process.env.ADMIN_ORIGIN||req.nextUrl.origin).split(",")[0]!.trim();
}
