import { ForbiddenException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import { PermissionsGuard } from "./permissions.guard";
import { REQUIRE_PERMISSION, REQUIRE_ROLE } from "./permission.decorator";

function authorize(permissions: string[], permission: string, role?: string, roles: string[] = []) {
  const reflector={getAllAndOverride:vi.fn((key:string)=>key===REQUIRE_PERMISSION?permission:key===REQUIRE_ROLE?role:undefined)};
  const guard=new PermissionsGuard(reflector as never);
  return ()=>guard.canActivate({getHandler:()=>null,getClass:()=>null,switchToHttp:()=>({getRequest:()=>({user:{permissions,roles}})})} as never);
}
describe("PermissionsGuard exact authorization",()=>{
  it("rejects custom action grants as a substitute for a different action",()=>{
    for(const grant of ["jobs.export","jobs.manage","jobs.read.all","jobs.read"]) expect(authorize([grant],"jobs.dispatch")).toThrow(ForbiddenException);
  });
  it("accepts only exact namespaced permission or explicit wildcard",()=>{
    expect(authorize(["public.orders.read_own"],"public.orders.read_own")()).toBe(true);
    expect(authorize(["*"],"jobs.dispatch")()).toBe(true);
    expect(authorize(["public.orders.read_own"],"public.orders.create")).toThrow(ForbiddenException);
  });
  it("does not bypass a required role even with wildcard",()=>{
    expect(authorize(["*"],"jobs.dispatch","operator",["viewer"])).toThrow(ForbiddenException);
    expect(authorize(["*"],"jobs.dispatch","operator",["operator"])()).toBe(true);
  });
});
