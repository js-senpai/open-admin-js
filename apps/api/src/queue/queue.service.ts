import { Inject, Injectable, Logger, OnModuleDestroy, ServiceUnavailableException } from "@nestjs/common";
import { Queue } from "bullmq";
import type { ConnectionOptions } from "bullmq";
import { PrismaService } from "../common/prisma.service";
import { dispatchJobId, MAINTENANCE_JOB, MAINTENANCE_OPTIONS, QUEUE_NAME, withQueueDeadline } from "./queue-policy";
import { recordQueueEvent } from "./queue-log";

function redisConnection(): ConnectionOptions | undefined {
  const url = process.env.REDIS_URL?.trim();
  return url ? { url, connectTimeout: 3000, commandTimeout: 5000, maxRetriesPerRequest: 1, enableOfflineQueue: false } : undefined;
}

const emptyCounts = () => ({ active: 0, waiting: 0, completed: 0, failed: 0, delayed: 0 });

@Injectable()
export class QueueService implements OnModuleDestroy {
  private readonly logger = new Logger(QueueService.name);
  private readonly connection = redisConnection();
  private readonly queue = this.connection ? new Queue(QUEUE_NAME, { connection: this.connection }) : undefined;

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {
    this.queue?.on("error", () => this.logger.warn("Queue connection error"));
  }

  async onModuleDestroy() {
    await this.queue?.close();
  }

  private async counts() {
    if (!this.queue) return { counts: emptyCounts(), availability: "disabled" as const };
    try {
      await withQueueDeadline(this.queue.waitUntilReady());
      const counts = await withQueueDeadline(this.queue.getJobCounts("active", "waiting", "completed", "failed", "delayed"));
      return { counts, availability: "available" as const };
    } catch {
      return { counts: emptyCounts(), availability: "unavailable" as const };
    }
  }

  async getStats() {
    const [telemetry, recent] = await Promise.all([
      this.counts(),
      this.prisma.jobLog.findMany({ orderBy: { createdAt: "desc" }, take: 10 })
    ]);
    return { ...telemetry, recent };
  }

  async dispatch(userId: string, requestId?: unknown) {
    const jobId = dispatchJobId(userId, requestId);
    const queue = this.ensureRedisConfigured();
    const payload = { initiatedBy: userId, at: new Date().toISOString() };
    try {
      // Readiness failure must not schedule an add after the caller has timed out.
      await withQueueDeadline(queue.waitUntilReady());
      await withQueueDeadline(queue.add(MAINTENANCE_JOB, payload, { ...MAINTENANCE_OPTIONS, jobId }));
    } catch {
      throw new ServiceUnavailableException({
        message: "Queue unavailable or enqueue outcome unknown. Retry using the same requestId.",
        code: "QUEUE_UNAVAILABLE"
      });
    }
    // A log failure cannot undo a successful Redis acknowledgement.
    try {
      await withQueueDeadline(recordQueueEvent(this.prisma, jobId, "queued", "queued", { queueJobId: jobId, initiatedBy: userId }));
    } catch {
      this.logger.warn("Queued job log unavailable; operator review required");
    }
    return { id: jobId, name: MAINTENANCE_JOB };
  }

  private ensureRedisConfigured(): Queue {
    if (!this.queue) {
      throw new ServiceUnavailableException({
        message: "Redis is not configured. Set REDIS_URL to enable queues.",
        code: "REDIS_NOT_CONFIGURED"
      });
    }
    return this.queue;
  }
}
