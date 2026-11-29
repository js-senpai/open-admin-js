import { NextRequest } from "next/server";
import { TOKEN_COOKIE_AT, TOKEN_COOKIE_RT } from "../../../../lib/tokens";
import { isSameOrigin } from "../../../../lib/server-api";
import { authJson, authFailure, authUpstream, safeToken } from "../../../../lib/auth-proxy";
const COOKIE_OPTS={path:"/",maxAge:604800,sameSite:"lax" as const,secure:process.env.NODE_ENV==="production",httpOnly:true};
export async function POST(req:NextRequest){
  if(!isSameOrigin(req))return authJson({message:"Invalid origin"},403);
  const rt=req.cookies.get(TOKEN_COOKIE_RT)?.value;
  if(!safeToken(rt))return authJson({message:"No refresh token"},401);
  try{
    const upstream=await authUpstream("/auth/refresh",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({refreshToken:rt,realm:"admin"})},req.signal);
    if(upstream.status===401||upstream.status===403){
      const res=authJson({message:"Session expired"},401);
      res.cookies.set(TOKEN_COOKIE_AT,"",{...COOKIE_OPTS,maxAge:0});
      res.cookies.set(TOKEN_COOKIE_RT,"",{...COOKIE_OPTS,maxAge:0});
      return res;
    }
    const {accessToken,refreshToken}=upstream.data;
    if(!upstream.ok||!safeToken(accessToken)||!safeToken(refreshToken))return authJson({message:"Session refresh temporarily unavailable"},upstream.status===429?429:502,upstream.retryAfter?{"retry-after":upstream.retryAfter}:{});
    const res=authJson({ok:true});
    res.cookies.set(TOKEN_COOKIE_AT,accessToken,{...COOKIE_OPTS,maxAge:900});
    res.cookies.set(TOKEN_COOKIE_RT,refreshToken,COOKIE_OPTS);
    return res;
  }catch(error){return authFailure(error,"Session refresh temporarily unavailable");}
}
