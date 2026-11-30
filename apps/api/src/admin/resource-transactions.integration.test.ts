import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LocalStorage } from "@openadminjs/storage";
import { cleanupScope } from "./storage-cleanup";
import { appendBusinessIntent } from "../outbox/business-outbox";
import { compactTerminalBatch, resolveUncertain } from "../outbox/retention";
import { BusinessOutboxDispatcher, type OutboxHandler } from "../outbox/dispatcher";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma, PrismaClient } from "@prisma/client";
import { AdminResourceService } from "./admin-resource.service";
import type { PrismaService } from "../common/prisma.service";
import { registerResourceHooks, resetResourceHookRegistryForTests } from "../resources/resource-hooks.registry";

describe.skipIf(process.env.OPENADMIN_HOOK_DB_TEST !== "1")("resource lifecycle transactions (disposable PostgreSQL)",()=>{
  const suffix=randomUUID();
  let db:PrismaClient,service:AdminResourceService;
  let user:{id:string;permissions:string[]};
  const slug="hook-"+suffix;
  const marker="hook."+suffix;
  const writeMarker=async(prisma:unknown)=> {
    await (prisma as Prisma.TransactionClient).setting.create({data:{key:marker,group:"fixture",type:"string",value:"fixture"}});
  };
  beforeAll(async()=>{
    if (!/^postgres(?:ql)?:\/\/openadminjs:openadminjs@localhost:5432\/openadminjs(?:\?|$)/.test(process.env.DATABASE_URL??""))throw Error("Integration fixture requires disposable CI PostgreSQL");
    db=new PrismaClient();
    const row=await db.user.create({data:{email:suffix+"@example.test",passwordHash:"fixture-not-a-login-hash"}});
    user={id:row.id,permissions:["*"]};
    service=new AdminResourceService(db as unknown as PrismaService);
  });
  beforeEach(async()=>{
    resetResourceHookRegistryForTests();
    await db.auditLog.deleteMany({where:{userId:user.id}});
    await db.post.deleteMany({where:{slug}});
    await db.setting.deleteMany({where:{key:marker}});
  });
  afterAll(async()=>{
    resetResourceHookRegistryForTests();
    if(!db)return;
    try {
      if(user){await db.auditLog.deleteMany({where:{userId:user.id}});await db.post.deleteMany({where:{slug}});await db.setting.deleteMany({where:{key:marker}});await db.user.delete({where:{id:user.id}});}
    } finally {await db.$disconnect();}
  });
  async function assertNoSideEffects(){expect(await db.setting.count({where:{key:marker}})).toBe(0);expect(await db.auditLog.count({where:{userId:user.id}})).toBe(0);}
  it("rolls back before hook side effects on validation failure",async()=>{
    registerResourceHooks("posts",{beforeCreate:async({prisma,data})=>{await writeMarker(prisma);data.unknownField="fixture";}});
    await expect(service.create("posts",{title:"Fixture",slug},user)).rejects.toThrow();
    expect(await db.post.count({where:{slug}})).toBe(0);await assertNoSideEffects();
  });
  it("rolls back create and audit when afterCreate fails",async()=>{
    registerResourceHooks("posts",{afterCreate:async({prisma,record})=>{expect(await (prisma as Prisma.TransactionClient).post.findUnique({where:{id:(record as {id:string}).id}})).not.toBeNull();await writeMarker(prisma);throw Error("fixture hook failed");}});
    await expect(service.create("posts",{title:"Fixture",slug},user)).rejects.toThrow("fixture hook failed");
    expect(await db.post.count({where:{slug}})).toBe(0);await assertNoSideEffects();
  });
  it("rolls back update and hook changes on afterUpdate failure",async()=>{
    const row=await db.post.create({data:{title:"Before",slug}});
    registerResourceHooks("posts",{beforeUpdate:async({prisma})=>writeMarker(prisma),afterUpdate:()=>{throw Error("fixture update failed");}});
    await expect(service.update("posts",row.id,{title:"After"},user)).rejects.toThrow("fixture update failed");
    expect((await db.post.findUniqueOrThrow({where:{id:row.id}})).title).toBe("Before");await assertNoSideEffects();
  });
  it("rolls back delete and hook changes on afterDelete failure",async()=>{
    const row=await db.post.create({data:{title:"Before",slug}});
    registerResourceHooks("posts",{afterDelete:async({prisma})=>{await writeMarker(prisma);throw Error("fixture delete failed");}});
    await expect(service.delete("posts",row.id,user)).rejects.toThrow("fixture delete failed");
    expect(await db.post.findUnique({where:{id:row.id}})).not.toBeNull();await assertNoSideEffects();
  });
  it("commits validated payload, hook change and audit together",async()=>{
    registerResourceHooks("posts",{beforeCreate:({data})=>{data.title=String(data.title).trim();},afterCreate:async({prisma})=>writeMarker(prisma)});
    const result=await service.create("posts",{title:" Fixture ",slug},user);
    expect(result).toMatchObject({title:"Fixture",slug});
    expect(await db.setting.count({where:{key:marker}})).toBe(1);
    expect(await db.auditLog.count({where:{userId:user.id,action:"create"}})).toBe(1);
  });
  it("commits or rolls back a business outbox reference with the resource and audit", async () => {
    const topic = "fixture." + suffix.replace(/-/g, "");
    const intent = { topic, key: suffix, reference: "post_reference" };
    try {
      registerResourceHooks("posts", { afterCreate: async ({ prisma }) => {
        await appendBusinessIntent(prisma as Prisma.TransactionClient, intent);
        throw Error("outbox rollback");
      } });
      await expect(service.create("posts", { title: "Fixture", slug }, user)).rejects.toThrow("outbox rollback");
      expect(await db.outboxEvent.count({ where: { topic } })).toBe(0);
      expect(await db.post.count({ where: { slug } })).toBe(0);
      await assertNoSideEffects();
      resetResourceHookRegistryForTests();
      registerResourceHooks("posts", { afterCreate: async ({ prisma }) => {
        const tx = prisma as Prisma.TransactionClient;
        const id = await appendBusinessIntent(tx, intent);
        expect(await appendBusinessIntent(tx, intent)).toBe(id);
      } });
      await service.create("posts", { title: "Fixture", slug }, user);
      expect(await db.outboxEvent.findMany({ where: { topic } })).toMatchObject([{ topic, reference: intent.reference, status: "pending" }]);
      expect(await db.auditLog.count({ where: { userId: user.id, action: "create" } })).toBe(1);
    } finally {
      await db.outboxEvent.deleteMany({ where: { topic } });
    }
  });
  it("fences competing dispatcher claims across two Prisma clients", async () => {
    const other = new PrismaClient();
    const topic = "dispatcher." + suffix.replace(/-/g, "");
    let calls = 0;
    const handler: OutboxHandler = async () => { calls++; return "completed"; };
    try {
      const id = await db.$transaction(tx => appendBusinessIntent(tx, { topic, key: suffix, reference: "fixture" }));
      const handlers = new Map([[topic, handler]]);
      const a = new BusinessOutboxDispatcher(db, handlers);
      const b = new BusinessOutboxDispatcher(other, handlers);
      await Promise.all([a.runBatch(), b.runBatch()]);
      expect(calls).toBe(1);
      expect(await db.outboxEvent.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: "completed", attempts: 1, leaseToken: null });
      expect(await db.$transaction(tx => appendBusinessIntent(tx, { topic, key: suffix, reference: "fixture" }))).toBe(id);
      expect(await db.outboxEvent.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: "completed", attempts: 1 });
      const expired = await db.$transaction(tx => appendBusinessIntent(tx, { topic, key: suffix + "-expired", reference: "fixture" }));
      await db.outboxEvent.update({ where: { id: expired }, data: { status: "processing", attempts: 1, leaseToken: randomUUID(), leaseUntil: new Date(0) } });
      await b.runBatch();
      expect(calls).toBe(1);
      expect(await db.outboxEvent.findUniqueOrThrow({ where: { id: expired } })).toMatchObject({ status: "uncertain", leaseToken: null, leaseUntil: null });
    } finally {
      try { await db.outboxEvent.deleteMany({ where: { topic } }); } finally { await other.$disconnect(); }
    }
  });
  it("reconciles an uncertain event once and preserves replay after terminal compaction", async () => {
    const other = new PrismaClient();
    const topic = "retention." + suffix.replace(/-/g, "");
    const intent = { topic, key: suffix, reference: "fixture" };
    try {
      const id = await db.$transaction(tx => appendBusinessIntent(tx, intent));
      await db.outboxEvent.update({ where: { id }, data: { status: "uncertain", attempts: 1 } });
      const first = { id, decision: "completed" as const, evidenceId: "fixture_case", attempt: 1 };
      const second = { ...first, decision: "dead" as const };
      const results = await Promise.all([resolveUncertain(db, first), resolveUncertain(other, second)]);
      expect(results.filter(Boolean)).toHaveLength(1);
      const winner = results[0] ? first : second;
      expect(await resolveUncertain(db, winner)).toBe(true);
      const old = new Date("2000-01-01T00:00:00Z");
      await db.outboxEvent.update({ where: { id }, data: { updatedAt: old } });
      const now = new Date("2001-01-01T00:00:00Z");
      const compacted = await Promise.all([compactTerminalBatch(db, old, now), compactTerminalBatch(other, old, now)]);
      expect(compacted.reduce((a,b) => a+b, 0)).toBe(1);
      const archived = await db.outboxEvent.findUniqueOrThrow({ where: { id } });
      expect(archived).toMatchObject({ status: winner.decision, reference: "", archivedAt: now, attempts: 1 });
      expect(archived.referenceDigest).toMatch(/^[a-f0-9]{64}$/);
      expect(archived.resolutionDigest).toMatch(/^[a-f0-9]{64}$/);
      expect(await db.$transaction(tx => appendBusinessIntent(tx, intent))).toBe(id);
      await expect(db.$transaction(tx => appendBusinessIntent(tx, { ...intent, reference: "other" }))).rejects.toThrow("conflict");
      expect(await resolveUncertain(db, winner)).toBe(true);
      expect(await db.outboxEvent.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: archived.status, attempts: archived.attempts, archivedAt: archived.archivedAt, reference: "", referenceDigest: archived.referenceDigest, resolutionDigest: archived.resolutionDigest, resolvedAt: archived.resolvedAt });
    } finally {
      try { await db.outboxEvent.deleteMany({ where: { topic } }); } finally { await other.$disconnect(); }
    }
  });
  it("commits file deletion and cleanup intent together, then recovers after unlink failure",async()=>{
    const root=await mkdtemp(join(tmpdir(),"openadmin-cleanup-db-"));
    const volume="fixture-"+randomUUID();
    const oldRoot=process.env.UPLOADS_ROOT,oldVolume=process.env.OPENADMIN_STORAGE_VOLUME_ID;
    process.env.UPLOADS_ROOT=root;process.env.OPENADMIN_STORAGE_VOLUME_ID=volume;
    const scope=cleanupScope(root,volume), storage=new LocalStorage(root);
    const fileService=new AdminResourceService(db as unknown as PrismaService);
    const restarted=new AdminResourceService(db as unknown as PrismaService);
    let assetId:string|undefined;
    let restoreRemove:(()=>void)|undefined;
    try {
      const stored=await storage.put(Buffer.from("fixture"),{filename:"fixture.txt",path:"",mimeType:"text/plain",size:7});
      const asset=await db.fileAsset.create({data:stored});assetId=asset.id;
      registerResourceHooks("files",{afterDelete:()=>{throw Error("fixture rollback");}});
      await expect(fileService.delete("files",asset.id,user)).rejects.toThrow("fixture rollback");
      expect(await db.fileAsset.findUnique({where:{id:asset.id}})).not.toBeNull();
      expect(await db.jobLog.count({where:{name:scope}})).toBe(0);
      expect(await storage.read(stored.path)).toEqual(Buffer.from("fixture"));
      resetResourceHookRegistryForTests();
      const remove=vi.spyOn(LocalStorage.prototype,"delete").mockRejectedValueOnce(Error("fixture unlink"));
      restoreRemove=()=>remove.mockRestore();
      await expect(fileService.delete("files",asset.id,user)).resolves.toEqual({ok:true});
      expect(await db.fileAsset.findUnique({where:{id:asset.id}})).toBeNull();
      expect(await db.auditLog.count({where:{userId:user.id,resource:"files",resourceId:asset.id,action:"delete"}})).toBe(1);
      expect(await db.jobLog.findFirst({where:{name:scope}})).toMatchObject({status:"outbox.pending"});
      expect(await storage.read(stored.path)).toEqual(Buffer.from("fixture"));
      restoreRemove();restoreRemove=undefined;
      await restarted.reconcileStorageCleanup();
      expect(await db.jobLog.findFirst({where:{name:scope}})).toMatchObject({status:"outbox.completed"});
      await expect(storage.read(stored.path)).rejects.toThrow();
    }finally{
      restoreRemove?.();
      resetResourceHookRegistryForTests();
      if(oldRoot===undefined)delete process.env.UPLOADS_ROOT;else process.env.UPLOADS_ROOT=oldRoot;
      if(oldVolume===undefined)delete process.env.OPENADMIN_STORAGE_VOLUME_ID;else process.env.OPENADMIN_STORAGE_VOLUME_ID=oldVolume;
      await fileService.onModuleDestroy();await restarted.onModuleDestroy();
      try{if(assetId)await db.fileAsset.deleteMany({where:{id:assetId}});await db.jobLog.deleteMany({where:{name:scope}});}
      finally{await rm(root,{recursive:true,force:true});}
    }
  });
});
