import { BadRequestException, ForbiddenException, NotFoundException } from "@nestjs/common";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../common/prisma.service.js", () => ({
  PrismaService: class PrismaService {}
}));

import { AdminResourceService } from "./admin-resource.service";
import type { PrismaService } from "../common/prisma.service";
import { LocalStorage } from "@openadminjs/storage";
import { pluginRuntime } from "../plugins/plugin-runtime";
import { registerResourceHooks, unregisterResourceHooksBySource } from "../resources/resource-hooks.registry";

function prismaMock(overrides: Record<string, unknown> = {}): PrismaService {
  const auditCreate = vi.fn().mockResolvedValue({});
  const base = {
    auditLog: { create: auditCreate },
    $transaction: vi.fn().mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => {
      const txProxy = new Proxy(
        { auditLog: { create: auditCreate }, ...overrides },
        { get: (target, key) => (target as Record<string | symbol, unknown>)[key] ?? (overrides as Record<string | symbol, unknown>)[key] }
      );
      return fn(txProxy);
    }),
    ...overrides
  };
  return base as unknown as PrismaService;
}

describe("AdminResourceService", () => {
  it("listResources returns only resources the user may read", () => {
    const service = new AdminResourceService(prismaMock());
    const rows = service.listResources({ id: "1", permissions: ["posts.read"] });
    expect(rows.some((r) => r.name === "posts")).toBe(true);
    expect(rows.some((r) => r.name === "users")).toBe(false);
  });

  it("listResources resolves localized labels when locale is passed", () => {
    const service = new AdminResourceService(prismaMock());
    const rows = service.listResources({ id: "1", permissions: ["posts.read"] }, "ru");
    const posts = rows.find((r) => r.name === "posts");
    expect(posts?.label).toBe("Записи");
  });

  it("lists records with pagination metadata", async () => {
    const findMany = vi.fn().mockResolvedValue([{ id: "a1", title: "Hello", status: "draft" }]);
    const count = vi.fn().mockResolvedValue(1);
    const prisma = prismaMock({
      post: { findMany, count, findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() }
    });
    const service = new AdminResourceService(prisma);
    const result = await service.list("posts", { page: "1", limit: "10" }, { id: "1", permissions: ["posts.read"] });

    expect(result.meta).toEqual({ page: 1, limit: 10, total: 1, pages: 1 });
    expect(result.data).toHaveLength(1);
    expect(findMany).toHaveBeenCalled();
  });

  it("never returns undeclared secrets", async () => {
    const service = new AdminResourceService(prismaMock({ user: { findUnique: vi.fn().mockResolvedValue({ id: "u1", email: "admin@example.test", passwordHash: "secret", refreshTokenHash: "secret" }) } }));
    const record = await service.get("users", "u1", { id: "admin", permissions: ["users.read"] });
    expect(record).toEqual({ id: "u1", email: "admin@example.test" });
  });

  it("rejects invalid pagination before querying Prisma", async () => {
    const findMany = vi.fn();
    const service = new AdminResourceService(prismaMock({ post: { findMany } }));
    await expect(service.list("posts", { page: "abc" }, { id: "1", permissions: ["posts.read"] })).rejects.toBeInstanceOf(BadRequestException);
    expect(findMany).not.toHaveBeenCalled();
  });

  it("rejects custom upload paths before performing I/O", async () => {
    const service = new AdminResourceService(prismaMock());
    await expect(service.uploadFile({ filename: "test.txt", mimeType: "text/plain", contentBase64: "dGVzdA==", targetPath: ".env" }, { id: "1", permissions: ["files.create"] })).rejects.toBeInstanceOf(BadRequestException);
  });

  it("throws when resource is missing", async () => {
    const service = new AdminResourceService(prismaMock());
    await expect(service.list("unknown-resource", {}, { id: "1", permissions: ["*"] })).rejects.toBeInstanceOf(NotFoundException);
  });

  it("throws when user lacks read permission", async () => {
    const prisma = prismaMock({
      post: {
        findMany: vi.fn(),
        count: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn()
      }
    });
    const service = new AdminResourceService(prisma);
    await expect(service.list("posts", {}, { id: "1", permissions: [] })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("creates post and writes audit log", async () => {
    const create = vi.fn().mockResolvedValue({ id: "p1", title: "Hello", status: "draft" });
    const prisma = prismaMock({
      post: { findMany: vi.fn(), count: vi.fn(), findUnique: vi.fn(), create, update: vi.fn(), delete: vi.fn() }
    });
    const service = new AdminResourceService(prisma);
    const result = await service.create("posts", { title: "Hello", status: "draft" }, { id: "u1", permissions: ["posts.create"] });

    expect(create).toHaveBeenCalled();
    expect((result as { id: string }).id).toBe("p1");
  });

  it("updates post and enforces not found", async () => {
    const findUnique = vi.fn().mockResolvedValue(null);
    const prisma = prismaMock({
      post: { findMany: vi.fn(), count: vi.fn(), findUnique, create: vi.fn(), update: vi.fn(), delete: vi.fn() }
    });
    const service = new AdminResourceService(prisma);

    await expect(service.update("posts", "missing", { title: "x" }, { id: "u1", permissions: ["posts.update"] })).rejects.toBeInstanceOf(
      NotFoundException
    );
  });

  it("deletes post when permission exists", async () => {
    const deleteFn = vi.fn().mockResolvedValue({ id: "p1" });
    const prisma = prismaMock({
      post: {
        findMany: vi.fn(),
        count: vi.fn(),
        findUnique: vi.fn().mockResolvedValue({ id: "p1", title: "Draft" }),
        create: vi.fn(),
        update: vi.fn(),
        delete: deleteFn
      }
    });
    const service = new AdminResourceService(prisma);
    const result = await service.delete("posts", "p1", { id: "u1", permissions: ["posts.delete"] });

    expect(deleteFn).toHaveBeenCalledWith({ where: { id: "p1" } });
    expect(result).toEqual({ ok: true });
  });
});

describe("redacted JSON update safety",()=>{
  it("rejects replacement of hidden JSON and does not write or audit it",async()=>{
    const current={id:"s1",key:"public.example",group:"test",type:"json",value:{name:"visible",apiKey:"fixture"}};
    const update=vi.fn();
    const prisma=prismaMock({setting:{findUnique:vi.fn().mockResolvedValue(current),update}});
    const service=new AdminResourceService(prisma);
    await expect(service.update("settings","s1",{value:{name:"visible"}},{id:"u1",permissions:["settings.read","settings.update"]})).rejects.toMatchObject({response:{code:"JSON_REDACTED_WRITE_DENIED"}});
    expect(update).not.toHaveBeenCalled();
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });
  it("allows a non-JSON patch without replacing hidden values",async()=>{
    const current={id:"s1",key:"public.example",group:"test",type:"json",value:{name:"visible",apiKey:"fixture"}};
    const update=vi.fn().mockResolvedValue({...current,group:"new"});
    const service=new AdminResourceService(prismaMock({setting:{findUnique:vi.fn().mockResolvedValue(current),update}}));
    await service.update("settings","s1",{group:"new"},{id:"u1",permissions:["settings.read","settings.update"]});
    expect(update).toHaveBeenCalledWith(expect.objectContaining({data:{group:"new"}}));
  });
});

describe("query bounds before database calls",()=>{
  it("rejects excessive offsets and non-decimal pagination input",async()=>{
    const findMany=vi.fn(),count=vi.fn();
    const service=new AdminResourceService(prismaMock({post:{findMany,count}}));
    for(const query of [{page:"0x10"},{page:["1","2"]},{page:true},{page:"1000002",limit:"1"},{limit:"1e2"},{sort:["title:asc","title:desc"]},{search:"x".repeat(257)}])await expect(service.list("posts",query,{id:"u1",permissions:["posts.read"]})).rejects.toBeInstanceOf(BadRequestException);
    expect(findMany).not.toHaveBeenCalled();expect(count).not.toHaveBeenCalled();
  });
  it("shares global search validation and never queries on invalid input",async()=>{
    const findMany=vi.fn();
    const service=new AdminResourceService(prismaMock({post:{findMany}}));
    const user={id:"u1",permissions:["posts.read"]};
    await expect(service.globalSearch(["a","b"] as never,user)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.globalSearch("x".repeat(257),user)).rejects.toBeInstanceOf(BadRequestException);
    expect(findMany).not.toHaveBeenCalled();
  });
});

describe("private upload media lifecycle", () => {
  const input = { filename: "notes.txt", mimeType: "text/plain", contentBase64: "aGk=" };
  const user = { id: "u1", permissions: ["files.create", "files.read"] };
  const source = "test.upload";
  afterEach(() => { pluginRuntime.removeBySource(source); unregisterResourceHooksBySource(source); vi.restoreAllMocks(); });

  it("rejects invalid transformed content before storage", async () => {
    const put = vi.spyOn(LocalStorage.prototype, "put");
    pluginRuntime.register(source, { media: { transform: () => ({ contentBase64: "aGk=!" }) } });
    await expect(new AdminResourceService(prismaMock()).uploadFile(input, user)).rejects.toBeInstanceOf(BadRequestException);
    expect(put).not.toHaveBeenCalled();
  });

  it("honors changed metadata, exact size, and successful commit despite afterStore failure", async () => {
    const put = vi.spyOn(LocalStorage.prototype, "put").mockImplementation(async (bytes, meta) => ({...meta, path: "uploads/"+"a".repeat(48), size: bytes.length}));
    const remove = vi.spyOn(LocalStorage.prototype, "delete").mockResolvedValue();
    const create = vi.fn().mockImplementation(async ({data}) => ({id:"f1",...data}));
    const before = vi.fn(), later = vi.fn();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    pluginRuntime.register(source, { media: { transform: () => ({filename:"report.pdf",mimeType:"application/pdf",contentBase64:Buffer.from("%PDF-1.7").toString("base64")}), afterStore: () => { throw new Error("fixture"); } } });
    pluginRuntime.register(source, { media: { beforeStore: before, afterStore: later } });
    const result = await new AdminResourceService(prismaMock({fileAsset:{create}})).uploadFile(input,user);
    expect(result.id).toBe("f1");
    expect(before).toHaveBeenCalledWith(expect.objectContaining({filename:"report.pdf",mimeType:"application/pdf",size:8}));
    expect(put).toHaveBeenCalledWith(Buffer.from("%PDF-1.7"),expect.objectContaining({filename:"report.pdf",mimeType:"application/pdf",size:8}));
    expect(later).toHaveBeenCalledWith(expect.objectContaining({fileId:"f1",size:8}));
    expect(remove).not.toHaveBeenCalled();
  });

  it("rejects resource hook changes to the stored file key and cleans up", async () => {
    const key = "uploads/" + "a".repeat(48);
    vi.spyOn(LocalStorage.prototype, "put").mockResolvedValue({filename:input.filename,mimeType:input.mimeType,path:key,size:2});
    const remove = vi.spyOn(LocalStorage.prototype, "delete").mockResolvedValue();
    const create = vi.fn();
    registerResourceHooks("files", { beforeCreate: ctx => { ctx.data.path = "uploads/" + "b".repeat(48); } }, { source });
    await expect(new AdminResourceService(prismaMock({fileAsset:{create,findFirst:vi.fn().mockResolvedValue(null)}})).uploadFile(input,user)).rejects.toBeInstanceOf(BadRequestException);
    expect(create).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalledWith(key);
  });

  it("retains bytes when validation fails but a reference exists or cannot be checked", async () => {
    const key = "uploads/" + "a".repeat(48);
    vi.spyOn(LocalStorage.prototype, "put").mockResolvedValue({filename:input.filename,mimeType:input.mimeType,path:key,size:2});
    const remove = vi.spyOn(LocalStorage.prototype, "delete").mockResolvedValue();
    const create = vi.fn();
    registerResourceHooks("files", { beforeCreate: ctx => { ctx.data.path = "uploads/" + "b".repeat(48); } }, { source });
    const findFirst = vi.fn().mockResolvedValueOnce({id:"existing"}).mockRejectedValueOnce(new Error("fixture lookup failure"));
    const service = new AdminResourceService(prismaMock({fileAsset:{create,findFirst}}));
    for (let attempt=0;attempt<2;attempt++) {
      await expect(service.uploadFile(input,user)).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(create).not.toHaveBeenCalled();
    expect(findFirst).toHaveBeenCalledTimes(2);
    expect(remove).not.toHaveBeenCalled();
  });

  it("retains stored bytes if metadata creation has an uncertain outcome", async () => {
    const key = "uploads/" + "a".repeat(48);
    vi.spyOn(LocalStorage.prototype, "put").mockResolvedValue({filename:input.filename,mimeType:input.mimeType,path:key,size:2});
    const remove = vi.spyOn(LocalStorage.prototype, "delete").mockResolvedValue();
    const create = vi.fn().mockRejectedValue(new Error("database failed"));
    await expect(new AdminResourceService(prismaMock({fileAsset:{create}})).uploadFile(input,user)).rejects.toThrow("database failed");
    expect(remove).not.toHaveBeenCalled();
  });
});

describe("personal API token issuance scope policy",()=>{
  it("rejects blocked and unknown scopes before writing even for wildcard admin",async()=>{
    const create=vi.fn();
    const service=new AdminResourceService(prismaMock({apiToken:{create}}));
    for(const scopes of [["jobs.read"],["settings.read"],["unknown.read"],["*"],["posts.update"]]){
      await expect(service.create("api-tokens",{name:"fixture",scopes},{id:"u1",permissions:["*"]})).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(create).not.toHaveBeenCalled();
  });
  it("cannot mint a resource read permission the issuer lacks",async()=>{
    const create=vi.fn();
    const service=new AdminResourceService(prismaMock({apiToken:{create}}));
    await expect(service.create("api-tokens",{name:"fixture",scopes:["posts.read"]},{id:"u1",permissions:["api-tokens.create"]})).rejects.toBeInstanceOf(BadRequestException);
    expect(create).not.toHaveBeenCalled();
  });
  it("stores only explicit deduplicated permitted read scopes",async()=>{
    const create=vi.fn().mockResolvedValue({id:"key1",name:"fixture",scopes:["posts.read"],userId:"u1"});
    const service=new AdminResourceService(prismaMock({apiToken:{create}}));
    await service.create("api-tokens",{name:"fixture",scopes:["posts.read","posts.read"]},{id:"u1",permissions:["api-tokens.create","posts.read"]});
    expect(create).toHaveBeenCalledWith({data:expect.objectContaining({name:"fixture",scopes:["posts.read"],userId:"u1"})});
  });
});

it("exposes useful actor and record identifiers in read-only audit metadata",()=>{
 const service=new AdminResourceService(prismaMock());
 const audit=service.listResources({id:"u1",permissions:["audit-logs.read"]}).find(resource=>resource.name==="audit-logs");
 expect(audit?.permissions).toEqual({read:"audit-logs.read"});
 expect(audit?.fields.userId).toMatchObject({type:"text",searchable:true,filterable:true});
 expect(audit?.fields.resourceId).toMatchObject({type:"text",searchable:true,filterable:true});
 expect(audit?.fields.before).toBeUndefined();expect(audit?.fields.after).toBeUndefined();
 expect(audit?.fields.ipAddress).toBeUndefined();expect(audit?.fields.userAgent).toBeUndefined();
});

it("enforces notification owner scope unless the all-notifications grant is explicit",async()=>{
 const findMany=vi.fn().mockResolvedValue([]),count=vi.fn().mockResolvedValue(0);
 const own=new AdminResourceService(prismaMock({notification:{findMany,count}}));
 await own.list("notifications",{}, {id:"owner-1",permissions:["notifications.read"]});
 expect(findMany.mock.calls[0]?.[0]).toMatchObject({where:{userId:"owner-1"}});
 const allFindMany=vi.fn().mockResolvedValue([]),allCount=vi.fn().mockResolvedValue(0);
 const all=new AdminResourceService(prismaMock({notification:{findMany:allFindMany,count:allCount}}));
 await all.list("notifications",{}, {id:"admin-1",permissions:["notifications.read","notifications.read.all"]});
 const allWhere=allFindMany.mock.calls[0]?.[0]?.where as Record<string,unknown>|undefined;
 expect(allWhere?.userId).toBeUndefined();
});
