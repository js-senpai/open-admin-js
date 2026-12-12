import { NextRequest } from "next/server";
import { adminOrigin,authRedirect,authUpstream,safeToken } from "../../../../../lib/auth-proxy";
import { sessionCookieOptions } from "../../../../../lib/session-cookies";
export async function GET(req:NextRequest){
  const origin=adminOrigin(req);
  const failed=()=>authRedirect(new URL("/login?sso_error=1",origin));
  try{
    const r=await authUpstream("/auth/sso/oidc/start",{method:"POST"},req.signal);
    const {authorizeUrl,transaction}=r.data;
    if(!r.ok||typeof authorizeUrl!=="string"||authorizeUrl.length>8192||!safeToken(transaction))return failed();
    const url=new URL(authorizeUrl);
    if(url.protocol!=="https:"||url.username||url.password)return failed();
    const res=authRedirect(url);
    res.cookies.set("oajs_oidc",transaction,sessionCookieOptions(600,"/api/auth/oidc"));
    return res;
  }catch{return failed();}
}
