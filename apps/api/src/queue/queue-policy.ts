import { BadRequestException } from "@nestjs/common";
import { createHash, randomUUID } from "node:crypto";

export const QUEUE_NAME = "default";
export const MAINTENANCE_JOB = "maintenance.sync";
export const QUEUE_DEADLINE_MS = 5000;
export const MAINTENANCE_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 1000 },
  removeOnComplete: { age: 86400, count: 1000 },
  removeOnFail: { age: 604800, count: 1000 }
};
const hash = (parts: string[]) => createHash("sha256").update(JSON.stringify(parts)).digest("hex");

export function dispatchJobId(userId: string, requestId?: unknown): string {
  const key = requestId === undefined ? randomUUID() : requestId;
  if (typeof key !== "string" || key.length !== 36 || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(key)) {
    throw new BadRequestException("requestId must be a UUID v4");
  }
  return "maintenance-" + hash([userId, key.toLowerCase()]);
}

export function eventLogId(jobId: string, event: string): string {
  return "queue-" + hash([QUEUE_NAME, jobId, event]);
}

export function maintenancePayload(data: unknown): { initiatedBy: string; at: string } {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Invalid maintenance payload");
  const { initiatedBy, at } = data as Record<string, unknown>;
  if (typeof initiatedBy !== "string" || !initiatedBy || initiatedBy.length > 256 ||
      typeof at !== "string" || at.length !== 24 || !Number.isFinite(Date.parse(at)) || new Date(at).toISOString() !== at) {
    throw new Error("Invalid maintenance payload");
  }
  return { initiatedBy, at };
}

/** Bounds waiting, not cancellation of an already submitted Redis or database command. */
export async function withQueueDeadline<T>(operation: Promise<T>, ms = QUEUE_DEADLINE_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([operation, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Queue operation deadline exceeded")), ms);
    })]);
  } finally { if (timer !== undefined) clearTimeout(timer); }
}
