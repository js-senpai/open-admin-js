import { NextRequest } from "next/server";
import { TOKEN_COOKIE_AT, TOKEN_COOKIE_RT } from "../../../../lib/tokens";
import { isSameOrigin } from "../../../../lib/server-api";
import { authJson, authFailure, authStatus, authUpstream, safeToken } from "../../../../lib/auth-proxy";
const CLEAR_OPTS={path:"/",maxAge:0,sameSite:"lax" as const,httpOnly:true,secure:process.env.NODE_ENV==="production"};
export async function POST(req:NextRequest){
  if(!isSameOrigin(req))return authJson({message:"Invalid origin"},403);
  const at=req.cookies.get(TOKEN_COOKIE_AT)?.value;
  if(!safeToken(at))return authJson({message:"Session required"},401);
  try{
    const upstream=await authUpstream("/auth/logout",{method:"POST",headers:{authorization:"Bearer "+at}},req.signal,false);
    if(!upstream.ok)return authJson({message:"Logout failed"},authStatus(upstream.status));
    const res=authJson({ok:true});
    res.cookies.set(TOKEN_COOKIE_AT,"",CLEAR_OPTS);res.cookies.set(TOKEN_COOKIE_RT,"",CLEAR_OPTS);
    return res;
  }catch(error){return authFailure(error,"Logout failed");}
}
