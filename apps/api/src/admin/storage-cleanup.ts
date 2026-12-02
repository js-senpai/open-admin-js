import { createHash } from "node:crypto";
import { lstat } from "node:fs/promises";
import { resolve } from "node:path";
import type { Prisma } from "@prisma/client";
import type { StorageDriver } from "@openadminjs/storage";

type CleanupDb = Pick<Prisma.TransactionClient, "jobLog" | "fileAsset">;
export type CleanupIntent = { id: string; name: string; status: string; payload: unknown };
const PENDING = "outbox.pending";
const hash = (values: string[]) => createHash("sha256").update(JSON.stringify(values)).digest("hex");

export function cleanupScope(root: string, volume?: string): string {
  if (volume !== undefined && !/^[a-zA-Z0-9_-]{1,80}$/.test(volume)) throw new Error("Invalid storage volume identity");
  return "storage.cleanup." + hash([resolve(root), volume === undefined ? "manual" : "volume:" + volume]);
}

function validKey(path: unknown): path is string {
  return typeof path === "string" && path.length === 56 && /^uploads\/[a-f0-9]{48}$/.test(path);
}

function cleanupId(scope: string, assetId: string, path: string) {
  return "storage-" + hash([scope, assetId, path]);
}

/** Must be invoked within the transaction that deletes the metadata. */
export async function createStorageCleanupIntent(db: CleanupDb, scope: string, assetId: string, path: unknown): Promise<CleanupIntent> {
  if (!assetId || assetId.length > 256) throw new Error("Invalid file identity");
  const valid = validKey(path);
  return db.jobLog.create({ data: {
    id: cleanupId(scope, assetId, valid ? path : "invalid"),
    name: scope,
    status: valid ? PENDING : "outbox.invalid",
    payload: valid ? { assetId, path } : { assetId }
  } });
}

async function transition(db: CleanupDb, row: CleanupIntent, status: string) {
  return db.jobLog.updateMany({
    where: { id: row.id, name: row.name, status: PENDING },
    data: { status, updatedAt: new Date() }
  });
}

/** Idempotent unlink of an opaque key, never a general orphan sweep. */
export async function processStorageCleanup(db: CleanupDb, scope: string, root: string, storage: Pick<StorageDriver, "delete">, id: string) {
  const row = await db.jobLog.findUnique({ where: { id } });
  if (!row || row.name !== scope || row.status !== PENDING) return;
  const payload = row.payload;
  const { assetId, path } = payload && typeof payload === "object" && !Array.isArray(payload)
    ? payload as Record<string, unknown> : {};
  if (typeof assetId !== "string" || !assetId || assetId.length > 256 || !validKey(path) || cleanupId(scope, assetId, path) !== row.id) {
    await transition(db, row, "outbox.invalid");
    return;
  }
  // Rotate the pending batch; never acknowledge a failed storage operation.
  if (!(await transition(db, row, PENDING)).count) return;
  const reference = await db.fileAsset.findFirst({ where: { path }, select: { id: true } });
  if (reference) {
    await transition(db, row, "outbox.referenced");
    return;
  }
  // LocalStorage creates missing directories by design; a missing mount must not
  // be mistaken for a successful unlink of an absent object.
  const stat = await lstat(root);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("Storage root unavailable");
  await storage.delete(path);
  await transition(db, row, "outbox.completed");
}
