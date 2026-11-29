import { NextRequest } from "next/server";
import { TOKEN_COOKIE_AT, TOKEN_COOKIE_RT } from "../../../../lib/tokens";
import { isSameOrigin } from "../../../../lib/server-api";
import { authJson, authFailure, authStatus, authUpstream, safeToken } from "../../../../lib/auth-proxy";
import { sessionCookieOptions } from "../../../../lib/session-cookies";

function cleared() {
  const res = authJson({ok:true});
  res.cookies.set(TOKEN_COOKIE_AT,"",sessionCookieOptions(0));
  res.cookies.set(TOKEN_COOKIE_RT,"",sessionCookieOptions(0));
  return res;
}

export async function POST(req:NextRequest){
  if(!isSameOrigin(req))return authJson({message:"Invalid origin"},403);
  const at=req.cookies.get(TOKEN_COOKIE_AT)?.value, rt=req.cookies.get(TOKEN_COOKIE_RT)?.value;
  try{
    if(safeToken(at)){
      const upstream=await authUpstream("/auth/logout",{method:"POST",headers:{authorization:"Bearer "+at}},req.signal,false);
      if(upstream.ok)return cleared();
      if(upstream.status!==401&&upstream.status!==403)return authJson({message:"Logout failed"},authStatus(upstream.status));
    }
    if(safeToken(rt)){
      const upstream=await authUpstream("/auth/logout/refresh",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({refreshToken:rt,realm:"admin"})},req.signal,false);
      if(!upstream.ok)return authJson({message:"Logout failed"},authStatus(upstream.status));
    }
    // No credential, or server-confirmed completion/invalid access.
    return cleared();
  }catch(error){return authFailure(error,"Logout failed");}
}
