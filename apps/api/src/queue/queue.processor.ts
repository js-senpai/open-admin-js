import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { UnrecoverableError, Worker } from "bullmq";
import type { ConnectionOptions, Job } from "bullmq";
import { PrismaService } from "../common/prisma.service";
import { eventLogId, maintenancePayload, MAINTENANCE_JOB, QUEUE_NAME } from "./queue-policy";
import { recordQueueEvent } from "./queue-log";

function redisConnection(): ConnectionOptions | undefined {
  const url = process.env.REDIS_URL?.trim();
  return url ? { url, maxRetriesPerRequest: null, connectTimeout: 3000 } : undefined;
}

type MaintenanceData = { initiatedBy?: string; at?: string };
@Injectable()
export class QueueProcessor implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(QueueProcessor.name);
  private worker?: Worker<MaintenanceData, { ok: boolean }>;

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  onModuleInit() {
    const connection = redisConnection();
    if (!connection) {
      this.logger.log("Redis is not configured; queue worker is disabled.");
      return;
    }
    this.worker = new Worker<MaintenanceData, { ok: boolean }>(QUEUE_NAME, (job) => this.process(job), { connection });
    this.worker.on("error", () => this.logger.warn("Queue worker connection error"));
  }

  async onModuleDestroy() {
    await this.worker?.close();
  }

  async process(job: Job<MaintenanceData>) {
    if (job.name !== MAINTENANCE_JOB || typeof job.id !== "string" || !job.id || job.id.length > 256) {
      throw new UnrecoverableError("Unsupported maintenance job");
    }
    let data: ReturnType<typeof maintenancePayload>;
    try { data = maintenancePayload(job.data); }
    catch { throw new UnrecoverableError("Invalid maintenance payload"); }
    const id = /^maintenance-[a-f0-9]{64}$/.test(job.id) ? job.id : job.id + "-" + job.timestamp;
    const payload = { queueJobId: job.id, ...data };
    const attempt = job.attemptsMade + 1;
    try {
      const completed = await this.prisma.jobLog.findUnique({ where: { id: eventLogId(id, "completed") }, select: { name: true, status: true } });
      if (completed?.name === MAINTENANCE_JOB && completed.status === "completed") return { ok: true };
      await recordQueueEvent(this.prisma, id, "processing-" + attempt, "processing", payload);
      // This built-in demo has no business or external side effects.
      await recordQueueEvent(this.prisma, id, "completed", "completed", payload);
      return { ok: true };
    } catch {
      const status = attempt < (job.opts.attempts ?? 1) ? "retrying" : "failed";
      try { await recordQueueEvent(this.prisma, id, status + "-" + attempt, status, payload, "Maintenance job failed"); }
      catch { this.logger.warn("Maintenance failure log unavailable"); }
      this.logger.warn("Maintenance job failed");
      throw new Error("Maintenance job failed");
    }
  }
}
