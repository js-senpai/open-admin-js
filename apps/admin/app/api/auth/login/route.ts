import { NextRequest } from "next/server";
import { TOKEN_COOKIE_AT, TOKEN_COOKIE_RT } from "../../../../lib/tokens";
import { isSameOrigin } from "../../../../lib/server-api";
import { authJson, authFailure, authStatus, authUpstream, readLogin, safeToken } from "../../../../lib/auth-proxy";
const COOKIE_OPTS={path:"/",maxAge:604800,sameSite:"lax" as const,secure:process.env.NODE_ENV==="production",httpOnly:true};
export async function POST(req:NextRequest){
  if(!isSameOrigin(req))return authJson({message:"Invalid origin"},403);
  try{
    const body=await readLogin(req);
    const upstream=await authUpstream("/auth/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)},req.signal);
    if(!upstream.ok)return authJson({message:upstream.status===429?"Too many requests":upstream.status<500?"Invalid credentials":"Authentication service temporarily unavailable"},authStatus(upstream.status),upstream.retryAfter?{"retry-after":upstream.retryAfter}:{});
    const {accessToken,refreshToken}=upstream.data;
    if(!safeToken(accessToken)||!safeToken(refreshToken))return authJson({message:"Invalid authentication response"},502);
    const res=authJson({ok:true});
    res.cookies.set(TOKEN_COOKIE_AT,accessToken,{...COOKIE_OPTS,maxAge:900});
    res.cookies.set(TOKEN_COOKIE_RT,refreshToken,COOKIE_OPTS);
    return res;
  }catch(error){return authFailure(error);}
}
