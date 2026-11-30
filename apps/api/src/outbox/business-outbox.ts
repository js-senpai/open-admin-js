import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { referenceDigest } from "./retention";

export type BusinessIntent = { topic: string; key: string; reference: string };
const topicPattern = /^[a-z][a-z0-9]*(?:\.[a-z0-9]+)+$/;
const keyPattern = /^[A-Za-z0-9_-]{16,128}$/;
const referencePattern = /^[A-Za-z0-9_-]{1,128}$/;

/** Call only with the transaction client that performs the business write.
 * The reference is an opaque non-secret identifier, never an external payload. */
export async function appendBusinessIntent(tx: Pick<Prisma.TransactionClient, "outboxEvent">, intent: BusinessIntent): Promise<string> {
  if (typeof (tx as { $transaction?: unknown }).$transaction === "function") throw new Error("Outbox producer requires a transaction client");
  if (!intent || typeof intent !== "object" || Array.isArray(intent) ||
      Object.keys(intent).length !== 3 || !Object.hasOwn(intent, "topic") ||
      !Object.hasOwn(intent, "key") || !Object.hasOwn(intent, "reference")) throw new Error("Invalid outbox intent");
  const { topic, key, reference } = intent;
  if (typeof topic !== "string" || topic.length > 96 || !topicPattern.test(topic) ||
      typeof key !== "string" || !keyPattern.test(key) ||
      typeof reference !== "string" || !referencePattern.test(reference)) throw new Error("Invalid outbox intent");
  const id = createHash("sha256").update(JSON.stringify(["business-outbox-v1", topic, key])).digest("hex");
  const row = await tx.outboxEvent.upsert({
    where: { id }, create: { id, topic, reference }, update: {},
    select: { id: true, topic: true, reference: true, status: true, archivedAt: true, referenceDigest: true }
  });
  const matches = row.archivedAt === null
    ? row.reference === reference && row.referenceDigest === null
    : (row.status === "completed" || row.status === "dead") && row.reference === "" && row.referenceDigest === referenceDigest(id, reference);
  if (row.id !== id || row.topic !== topic || !matches) throw new Error("Outbox intent conflict");
  return id;
}
