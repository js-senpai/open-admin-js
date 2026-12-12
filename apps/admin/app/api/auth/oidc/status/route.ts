import { authJson,authUpstream } from "../../../../../lib/auth-proxy";
export async function GET(){
  try{const r=await authUpstream("/auth/sso/oidc/status");return authJson({enabled:r.ok&&r.data.enabled===true});}
  catch{return authJson({enabled:false});}
}
