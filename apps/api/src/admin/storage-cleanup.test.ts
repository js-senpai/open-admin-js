import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm, writeFile, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LocalStorage } from "@openadminjs/storage";
import { cleanupScope, createStorageCleanupIntent, processStorageCleanup, type CleanupIntent } from "./storage-cleanup";

const key = "uploads/" + "a".repeat(48);
const assetId = "file_fixture";
let root: string;
let scope: string;
let storage: LocalStorage;
let rows: Map<string, CleanupIntent>;
let referenced: boolean;
let db: ReturnType<typeof fixture>;
function fixture() {
  return {
    jobLog: {
      create: vi.fn(async ({data}: {data:CleanupIntent}) => { rows.set(data.id, data); return data; }),
      findUnique: vi.fn(async ({where}: {where:{id:string}}) => rows.get(where.id) ?? null),
      updateMany: vi.fn(async ({where,data}: {where:{id:string;name:string;status:string};data:Partial<CleanupIntent>}) => {
        const row=rows.get(where.id);
        if(!row||row.name!==where.name||row.status!==where.status)return {count:0};
        rows.set(row.id,{...row,...data});
        return {count:1};
      })
    },
    fileAsset: { findFirst: vi.fn(async () => referenced ? {id:"other"} : null) }
  };
}
async function intent(path:unknown=key) {
  return createStorageCleanupIntent(db as never, scope, assetId, path);
}
async function run(row:CleanupIntent, namespace=scope) {
  return processStorageCleanup(db as never, namespace, root, storage, row.id);
}
describe("durable private storage cleanup",()=>{
  beforeEach(async()=>{
    root=await mkdtemp(join(tmpdir(),"openadmin-cleanup-"));
    scope=cleanupScope(root,"fixture-volume");
    storage=new LocalStorage(root);
    rows=new Map();
    referenced=false;
    db=fixture();
    await writeFile(join(root,key.slice(8)),"fixture");
  });
  afterEach(async()=>{vi.restoreAllMocks();await rm(root,{recursive:true,force:true});});
  it("persists an intent without deleting bytes, then completes idempotently",async()=>{
    const row=await intent();
    expect(row.status).toBe("outbox.pending");
    await access(join(root,key.slice(8)));
    await run(row);
    await expect(access(join(root,key.slice(8)))).rejects.toMatchObject({code:"ENOENT"});
    expect(rows.get(row.id)?.status).toBe("outbox.completed");
    await run(row);
    expect(rows.get(row.id)?.status).toBe("outbox.completed");
  });
  it("retains pending evidence when storage fails and retries after recovery",async()=>{
    const row=await intent();
    const remove=vi.spyOn(storage,"delete").mockRejectedValueOnce(new Error("private fixture"));
    await expect(run(row)).rejects.toThrow();
    expect(rows.get(row.id)?.status).toBe("outbox.pending");
    await run(row);
    expect(remove).toHaveBeenCalledTimes(2);
    expect(rows.get(row.id)?.status).toBe("outbox.completed");
  });
  it("does not unlink a key still referenced by another record",async()=>{
    const row=await intent();
    referenced=true;
    await run(row);
    await access(join(root,key.slice(8)));
    expect(rows.get(row.id)?.status).toBe("outbox.referenced");
  });
  it("does not process intents from a different storage volume",async()=>{
    const row=await intent();
    await run(row,cleanupScope(root,"other-volume"));
    expect(rows.get(row.id)?.status).toBe("outbox.pending");
    expect(db.fileAsset.findFirst).not.toHaveBeenCalled();
    await access(join(root,key.slice(8)));
  });
  it("does not retain or execute unsafe legacy paths",async()=>{
    const row=await intent("../private");
    expect(row.status).toBe("outbox.invalid");
    expect(JSON.stringify(row)).not.toContain("../private");
    await run(row);
    expect(db.fileAsset.findFirst).not.toHaveBeenCalled();
  });
  it("quarantines an altered payload without touching the filesystem",async()=>{
    const row=await intent();
    rows.set(row.id,{...row,payload:{assetId,path:"uploads/"+"b".repeat(48)}});
    await run(row);
    expect(rows.get(row.id)?.status).toBe("outbox.invalid");
    expect(db.fileAsset.findFirst).not.toHaveBeenCalled();
    await access(join(root,key.slice(8)));
  });
  it("does not report missing storage root as successful cleanup",async()=>{
    const row=await intent();
    await rm(root,{recursive:true});
    await expect(run(row)).rejects.toThrow();
    expect(rows.get(row.id)?.status).toBe("outbox.pending");
  });
  it("does not delete if the reference lookup fails",async()=>{
    const row=await intent();
    db.fileAsset.findFirst.mockRejectedValueOnce(new Error("private DB failure"));
    await expect(run(row)).rejects.toThrow();
    expect(rows.get(row.id)?.status).toBe("outbox.pending");
    await access(join(root,key.slice(8)));
  });
});
