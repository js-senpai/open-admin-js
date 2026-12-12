import type { PrismaService } from "../common/prisma.service";
import { eventLogId, MAINTENANCE_JOB } from "./queue-policy";

/** Unique primary key makes event recording idempotent across worker retries. */
export async function recordQueueEvent(prisma: PrismaService, jobId: string, event: string, status: string, payload: { queueJobId: string; initiatedBy: string; at?: string }, error?: string) {
  const id = eventLogId(jobId, event);
  try {
    await prisma.jobLog.create({ data: { id, name: MAINTENANCE_JOB, status, payload, ...(error ? { error } : {}) } });
  } catch (failure) {
    if (!failure || typeof failure !== "object" || !("code" in failure) || failure.code !== "P2002") throw failure;
    const existing = await prisma.jobLog.findUnique({ where: { id }, select: { name: true, status: true } });
    if (!existing || existing.name !== MAINTENANCE_JOB || existing.status !== status) throw failure;
  }
}
