import { ForbiddenException, UnauthorizedException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import { AuthGuard } from "./auth.guard";

function createContext(authHeader?: string, requiredRealm?: string) {
  const request: { headers: Record<string, string>; user?: unknown } = { headers: {} };
  if (authHeader) request.headers.authorization = authHeader;
  return {
    request,
    ctx: {
      getType: () => "http",
      switchToHttp: () => ({ getRequest: () => request }),
      getHandler: () => "handler",
      getClass: () => "class"
    },
    reflector: {
      getAllAndOverride: vi.fn().mockReturnValue(requiredRealm)
    }
  };
}

const mockConfig = { get: vi.fn().mockReturnValue("test-secret") };

describe("AuthGuard", () => {
  it("rejects missing token", async () => {
    const { ctx, reflector } = createContext(undefined);
    const guard = new AuthGuard({ verifyAsync: vi.fn() } as never, { user: { findUnique: vi.fn() } } as never, reflector as never, mockConfig as never);
    await expect(guard.canActivate(ctx as never)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it("rejects realm mismatch", async () => {
    const { ctx, reflector } = createContext("Bearer token", "public");
    const guard = new AuthGuard(
      { verifyAsync: vi.fn().mockResolvedValue({ sub: "u1", realm: "admin", sid: "s1" }) } as never,
      { user: { findUnique: vi.fn() } } as never,
      reflector as never,
      mockConfig as never
    );
    await expect(guard.canActivate(ctx as never)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("rejects disabled accounts even with a valid JWT", async () => {
    const { ctx, reflector } = createContext("Bearer token", "admin");
    const guard = new AuthGuard({ verifyAsync: vi.fn().mockResolvedValue({ sub: "u1", realm: "admin", sid: "s1" }) } as never, { user: { findUnique: vi.fn().mockResolvedValue({ id: "u1", status: "blocked" }) } } as never, reflector as never, mockConfig as never);
    await expect(guard.canActivate(ctx as never)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it("rejects malformed verified claims without querying the database", async () => {
    const { ctx, reflector } = createContext("Bearer token", "admin");
    const findUnique=vi.fn();
    const guard=new AuthGuard({verifyAsync:vi.fn().mockResolvedValue({realm:"admin"})} as never,{user:{findUnique}} as never,reflector as never,mockConfig as never);
    await expect(guard.canActivate(ctx as never)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(findUnique).not.toHaveBeenCalled();
  });

  it("does not turn database unavailability into an authentication failure", async () => {
    const { ctx, reflector } = createContext("Bearer token", "admin");
    const outage = new Error("DB temporarily unavailable");
    const guard = new AuthGuard(
      { verifyAsync: vi.fn().mockResolvedValue({sub:"u1",realm:"admin",sid:"s1"}) } as never,
      { user: { findUnique: vi.fn().mockRejectedValue(outage) } } as never,
      reflector as never, mockConfig as never
    );
    await expect(guard.canActivate(ctx as never)).rejects.toBe(outage);
  });

  it("attaches request.user for valid token", async () => {
    const { ctx, reflector, request } = createContext("Bearer token", "admin");
    const guard = new AuthGuard(
      { verifyAsync: vi.fn().mockResolvedValue({ sub: "u1", realm: "admin", sid: "s1" }) } as never,
      {
        session: { findFirst: vi.fn().mockResolvedValue({ id: "s1" }) },
        user: {
          findUnique: vi.fn().mockResolvedValue({
            id: "u1",
            status: "active",
            email: "admin@example.test",
            name: "Admin",
            roles: [{ role: { name: "admin", realm: "admin", permissions: [{ permission: { name: "*" } }] } }]
          })
        }
      } as never,
      reflector as never,
      mockConfig as never
    );
    await expect(guard.canActivate(ctx as never)).resolves.toBe(true);
    expect((request.user as { id: string }).id).toBe("u1");
  });
});

describe("personal API token authorization", () => {
  const token = "oajs_" + "a".repeat(43);
  function fixture(options: {method?:string;realm?:string;optIn?:boolean;type?:string;scopes?:unknown;live?:string[];roleRealm?:string;revoked?:boolean;status?:string} = {}) {
    const request: {headers:Record<string,string>;method:string;user?:unknown} = {headers:{authorization:"Bearer "+token},method:options.method??"GET"};
    const ctx={getType:()=>options.type??"http",getHandler:()=>"handler",getClass:()=>"class",switchToHttp:()=>({getRequest:()=>request})};
    const reflector={getAllAndOverride:vi.fn().mockReturnValue(options.realm??"admin"),get:vi.fn().mockReturnValue(options.optIn??true)};
    const findUnique=vi.fn().mockResolvedValue({id:"key1",userId:"u1",revokedAt:options.revoked?new Date():null,scopes:options.scopes??["posts.read","jobs.read","*","notifications.read"],user:{status:options.status??"active",email:"fixture@example.test",roles:[{role:{realm:options.roleRealm??"admin",permissions:(options.live??["posts.read"]).map(name=>({permission:{name}}))}}]}});
    const guard=new AuthGuard({verifyAsync:vi.fn()} as never,{apiToken:{findUnique}} as never,reflector as never,mockConfig as never);
    return {guard,ctx,request,findUnique};
  }
  it("permits only explicitly opted-in GET handlers in the admin realm",async()=>{
    for (const options of [{optIn:false},{method:"POST"},{realm:"public"}]) {
      const f=fixture(options);
      await expect(f.guard.canActivate(f.ctx as never)).rejects.toBeInstanceOf(ForbiddenException);
      expect(f.findUnique).not.toHaveBeenCalled();
    }
  });
  it("intersects stored scopes with live admin permissions on each request",async()=>{
    const f=fixture();
    await expect(f.guard.canActivate(f.ctx as never)).resolves.toBe(true);
    expect(f.request.user).toMatchObject({realm:"admin",roles:[],permissions:["posts.read"]});
    f.findUnique.mockResolvedValueOnce({id:"key1",userId:"u1",revokedAt:null,scopes:["posts.read"],user:{status:"active",roles:[]}});
    await expect(f.guard.canActivate(f.ctx as never)).rejects.toBeInstanceOf(UnauthorizedException);
  });
  it("does not carry wildcard, bypass or restricted scopes through even an admin wildcard",async()=>{
    const f=fixture({live:["*"],scopes:["posts.read","*","notifications.read.all","jobs.read","unknown.read"]});
    await expect(f.guard.canActivate(f.ctx as never)).resolves.toBe(true);
    expect(f.request.user).toMatchObject({permissions:["posts.read"]});
  });
  it("rejects revoked keys, disabled users, public-only roles and ineligible scopes",async()=>{
    for (const options of [{revoked:true},{status:"blocked"},{roleRealm:"public"},{scopes:["jobs.read","*"],live:["*"]}]) {
      const f=fixture(options);
      await expect(f.guard.canActivate(f.ctx as never)).rejects.toBeInstanceOf(UnauthorizedException);
    }
  });
});
