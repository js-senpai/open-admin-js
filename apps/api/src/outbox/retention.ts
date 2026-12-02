import { createHash } from "node:crypto";
import type { PrismaClient } from "@prisma/client";

export const referenceDigest = (id: string, reference: string) => createHash("sha256").update(JSON.stringify(["outbox-reference-v1", id, reference])).digest("hex");
type Db = Pick<PrismaClient, "outboxEvent" | "$transaction">;
const hex = /^[a-f0-9]{64}$/;
const opaque = /^[A-Za-z0-9_-]{1,128}$/;
const minimumAge = 90 * 24 * 60 * 60 * 1000;

/** Trusted operator assertion, not verification of provider evidence. Never requeues. */
export async function resolveUncertain(db: Db, input: { id: string; decision: "completed" | "dead"; evidenceId: string; attempt: number }): Promise<boolean> {
  if (typeof db.$transaction !== "function" || !input || typeof input.id !== "string" || !hex.test(input.id) ||
      (input.decision !== "completed" && input.decision !== "dead") ||
      typeof input.evidenceId !== "string" || !opaque.test(input.evidenceId) ||
      !Number.isSafeInteger(input.attempt) || input.attempt < 1 || input.attempt > 5) throw Error("Invalid outbox resolution");
  const { id, decision, evidenceId, attempt } = input;
  const resolutionDigest = createHash("sha256").update(JSON.stringify(["outbox-resolution-v1", id, decision, attempt, evidenceId])).digest("hex");
  const changed = await db.outboxEvent.updateMany({
    where: { id, status: "uncertain", attempts: attempt, leaseToken: null, leaseUntil: null, archivedAt: null, resolutionDigest: null },
    data: { status: decision, resolutionDigest, resolvedAt: new Date() }
  });
  if (changed.count === 1) return true;
  const existing = await db.outboxEvent.findUnique({ where: { id }, select: { status: true, attempts: true, resolutionDigest: true } });
  return existing?.status === decision && existing.attempts === attempt && existing.resolutionDigest === resolutionDigest;
}

/** Explicit bounded in-place compaction; never deletes identities or unresolved work. */
export async function compactTerminalBatch(db: Db, cutoff: Date, now = new Date()): Promise<number> {
  if (typeof db.$transaction !== "function" || !(cutoff instanceof Date) || !(now instanceof Date) ||
      !Number.isFinite(cutoff.getTime()) || !Number.isFinite(now.getTime()) || now.getTime() - cutoff.getTime() < minimumAge) throw Error("Invalid outbox retention cutoff");
  const where = { status: { in: ["completed", "dead"] }, archivedAt: null, leaseToken: null, leaseUntil: null, updatedAt: { lte: cutoff } };
  const rows = await db.outboxEvent.findMany({ where, orderBy: [{ updatedAt: "asc" }, { id: "asc" }], take: 100,
    select: { id: true, status: true, reference: true, updatedAt: true } });
  let count = 0;
  for (const row of rows) {
    if (!hex.test(row.id) || !opaque.test(row.reference)) continue;
    const changed = await db.outboxEvent.updateMany({
      where: { ...where, id: row.id, status: row.status, reference: row.reference, updatedAt: row.updatedAt, referenceDigest: null },
      data: { reference: "", referenceDigest: referenceDigest(row.id, row.reference), archivedAt: now }
    });
    count += changed.count;
  }
  return count;
}
