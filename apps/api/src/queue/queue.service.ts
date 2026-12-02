import { ConflictException, Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit, ServiceUnavailableException } from "@nestjs/common";
import { Queue } from "bullmq";
import type { ConnectionOptions } from "bullmq";
import { PrismaService } from "../common/prisma.service";
import { dispatchJobId, eventLogId, maintenancePayload, MAINTENANCE_JOB, MAINTENANCE_OPTIONS, QUEUE_NAME, withQueueDeadline } from "./queue-policy";
import { recordQueueEvent } from "./queue-log";

function redisConnection(): ConnectionOptions | undefined {
  const url = process.env.REDIS_URL?.trim();
  return url ? { url, connectTimeout: 3000, commandTimeout: 5000, maxRetriesPerRequest: 1, enableOfflineQueue: false } : undefined;
}

const emptyCounts = () => ({ active: 0, waiting: 0, completed: 0, failed: 0, delayed: 0 });
const INTENT_NAME = MAINTENANCE_JOB + ".intent";
const PENDING = "outbox.pending";
const COMPLETED = "outbox.completed";
const FAILED = "outbox.failed";
const INVALID = "outbox.invalid";
const RELAY_INTERVAL_MS = 15000;
const RELAY_BATCH = 10;
type IntentRow = { id: string; name: string; status: string; payload: unknown };

function parseIntent(row: IntentRow) {
  if (row.name !== INTENT_NAME || !row.payload || typeof row.payload !== "object" || Array.isArray(row.payload)) {
    throw new Error("Invalid maintenance intent");
  }
  const { queueJobId } = row.payload as Record<string, unknown>;
  if (typeof queueJobId !== "string" || !/^maintenance-[a-f0-9]{64}$/.test(queueJobId) || eventLogId(queueJobId, "intent") !== row.id) {
    throw new Error("Invalid maintenance intent identity");
  }
  return { jobId: queueJobId, payload: maintenancePayload(row.payload) };
}

@Injectable()
export class QueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(QueueService.name);
  private readonly connection = redisConnection();
  private readonly queue = this.connection ? new Queue(QUEUE_NAME, { connection: this.connection }) : undefined;
  private relayTimer?: ReturnType<typeof setInterval>;
  private relay?: Promise<void>;
  private stopping = false;

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {
    this.queue?.on("error", () => this.logger.warn("Queue connection error"));
  }

  onModuleInit() {
    if (!this.queue || this.relayTimer || this.stopping) return;
    this.relayTimer = setInterval(() => { void this.reconcilePending(); }, RELAY_INTERVAL_MS);
    this.relayTimer.unref();
  }

  async onModuleDestroy() {
    this.stopping = true;
    if (this.relayTimer) clearInterval(this.relayTimer);
    await this.relay;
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
      this.prisma.jobLog.findMany({ orderBy: { createdAt: "desc" }, take: 10, select: { id: true, name: true, status: true, createdAt: true } })
    ]);
    return { ...telemetry, recent };
  }

  private async persistIntent(jobId: string, userId: string): Promise<IntentRow> {
    const id = eventLogId(jobId, "intent");
    const payload = { queueJobId: jobId, ...maintenancePayload({ initiatedBy: userId, at: new Date().toISOString() }) };
    try {
      return await this.prisma.jobLog.create({ data: { id, name: INTENT_NAME, status: PENDING, payload } });
    } catch (failure) {
      if (!failure || typeof failure !== "object" || !("code" in failure) || failure.code !== "P2002") throw failure;
      const existing = await this.prisma.jobLog.findUnique({ where: { id } });
      if (!existing) throw failure;
      const parsed = parseIntent(existing);
      if (parsed.jobId !== jobId || parsed.payload.initiatedBy !== userId) throw new Error("Maintenance intent mismatch");
      return existing;
    }
  }

  private async transition(row: IntentRow, status: string) {
    return this.prisma.jobLog.updateMany({
      where: { id: row.id, name: INTENT_NAME, status: PENDING },
      data: { status, updatedAt: new Date() }
    });
  }

  private async deliver(queue: Queue, row: IntentRow): Promise<string> {
    let parsed: ReturnType<typeof parseIntent>;
    try { parsed = parseIntent(row); }
    catch {
      await this.transition(row, INVALID);
      return INVALID;
    }
    if (row.status !== PENDING) return row.status;
    const { jobId, payload } = parsed;
    const [complete, failed] = await Promise.all([
      this.prisma.jobLog.findUnique({ where: { id: eventLogId(jobId, "completed") }, select: { name: true, status: true } }),
      this.prisma.jobLog.findUnique({ where: { id: eventLogId(jobId, "failed-" + MAINTENANCE_OPTIONS.attempts) }, select: { name: true, status: true } })
    ]);
    if (complete?.name === MAINTENANCE_JOB && complete.status === "completed") {
      await this.transition(row, COMPLETED);
      return COMPLETED;
    }
    if (failed?.name === MAINTENANCE_JOB && failed.status === "failed") {
      await this.transition(row, FAILED);
      return FAILED;
    }
    // Rotate pending rows even when Redis fails, so one unavailable job cannot starve the batch.
    const touched = await this.transition(row, PENDING);
    if (!touched.count) {
      const current = await this.prisma.jobLog.findUnique({ where: { id: row.id } });
      if (!current || current.name !== INTENT_NAME || current.status === PENDING) throw new Error("Maintenance intent changed");
      return current.status;
    }
    await withQueueDeadline(queue.waitUntilReady());
    await withQueueDeadline(queue.add(MAINTENANCE_JOB, payload, { ...MAINTENANCE_OPTIONS, jobId }));
    // Redis acknowledgement is not a terminal state. Keep the intent pending until durable worker evidence.
    try {
      await withQueueDeadline(recordQueueEvent(this.prisma, jobId, "queued", "queued", { queueJobId: jobId, initiatedBy: payload.initiatedBy }));
    } catch {
      this.logger.warn("Queued job log unavailable; intent remains pending");
    }
    return PENDING;
  }

  reconcilePending(): Promise<void> {
    if (!this.queue || this.stopping) return Promise.resolve();
    if (this.relay) return this.relay;
    const queue = this.queue;
    this.relay = this.reconcileBatch(queue).catch(() => {
      this.logger.warn("Maintenance intent reconciliation unavailable");
    }).finally(() => { this.relay = undefined; });
    return this.relay;
  }

  private async reconcileBatch(queue: Queue) {
    const rows = await this.prisma.jobLog.findMany({
      where: { name: INTENT_NAME, status: PENDING },
      orderBy: [{ updatedAt: "asc" }, { id: "asc" }], take: RELAY_BATCH
    });
    for (const row of rows) {
      if (this.stopping) break;
      try { await this.deliver(queue, row); }
      catch { this.logger.warn("Maintenance intent remains pending; reconciliation will retry"); }
    }
  }

  async dispatch(userId: string, requestId?: unknown) {
    const jobId = dispatchJobId(userId, requestId);
    const queue = this.ensureRedisConfigured();
    let status: string;
    try {
      const intent = await withQueueDeadline(this.persistIntent(jobId, userId));
      status = await this.deliver(queue, intent);
    } catch {
      throw new ServiceUnavailableException({
        message: "Queue unavailable or submission outcome unknown. Retry using the same requestId.",
        code: "QUEUE_UNAVAILABLE"
      });
    }
    if (status === FAILED) {
      throw new ConflictException({ message: "Maintenance job failed; review before submitting a new request.", code: "QUEUE_TERMINAL_FAILURE" });
    }
    if (status !== COMPLETED && status !== PENDING) {
      throw new ServiceUnavailableException({ message: "Maintenance intent requires operator review.", code: "QUEUE_UNAVAILABLE" });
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
