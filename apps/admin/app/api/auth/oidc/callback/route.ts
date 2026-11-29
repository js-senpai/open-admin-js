import { NextRequest } from "next/server";
import { adminOrigin,authRedirect,authUpstream,safeToken } from "../../../../../lib/auth-proxy";
import { TOKEN_COOKIE_AT,TOKEN_COOKIE_RT } from "../../../../../lib/tokens";
export async function GET(req:NextRequest){
  const origin=adminOrigin(req);
  const cookieOpts={httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax" as const,path:"/"};
  const transaction=req.cookies.get("oajs_oidc")?.value,q=req.nextUrl.searchParams;
  const code=q.get("code"),state=q.get("state"),iss=q.get("iss")??undefined;
  let data:Record<string,unknown>={};
  if(safeToken(transaction)&&req.nextUrl.search.length<=16384&&q.getAll("code").length===1&&q.getAll("state").length===1&&q.getAll("iss").length<=1&&!q.has("error")&&code&&code.length<=8192&&state&&state.length<=1024&&(!iss||iss.length<=2048)){
    try{
      const r=await authUpstream("/auth/sso/oidc/exchange",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({transaction,code,state,iss})},req.signal);
      if(r.ok)data=r.data;
    }catch{/* fail closed; never expose provider data */}
  }
  const {accessToken,refreshToken}=data,ok=safeToken(accessToken)&&safeToken(refreshToken);
  const res=authRedirect(new URL(ok?"/dashboard":"/login?sso_error=1",origin));
  res.cookies.set("oajs_oidc","",{...cookieOpts,path:"/api/auth/oidc",maxAge:0});
  if(safeToken(accessToken)&&safeToken(refreshToken)){res.cookies.set(TOKEN_COOKIE_AT,accessToken,{...cookieOpts,maxAge:900});res.cookies.set(TOKEN_COOKIE_RT,refreshToken,{...cookieOpts,maxAge:604800});}
  return res;
}
