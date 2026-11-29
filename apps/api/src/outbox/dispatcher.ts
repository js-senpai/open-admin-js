import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";

export type DispatchResult = "completed" | "retry" | "uncertain";
export type OutboxHandler = (event: Readonly<{ id: string; topic: string; reference: string; attempt: number }>, signal: AbortSignal) => Promise<DispatchResult>;
type Db = Pick<PrismaClient, "outboxEvent" | "$transaction">;
const MAX_ATTEMPTS = 5;
const BATCH = 10;
const LEASE_MS = 60_000;
const HANDLER_MS = 30_000;
const validTopic = (topic: string) => topic.length <= 96 && /^[a-z][a-z0-9]*(?:\.[a-z0-9]+)+$/.test(topic);
const validReference = (reference: string) => /^[A-Za-z0-9_-]{1,128}$/.test(reference);

/** Explicitly opt-in application-owned worker; no public plugin or HTTP registration. */
export class BusinessOutboxDispatcher {
  private readonly handlers: Map<string, OutboxHandler>;
  private batch?: Promise<void>;
  private timer?: ReturnType<typeof setInterval>;
  private stopped = false;
  private handlerRunning = false;

  constructor(private readonly db: Db, handlers: ReadonlyMap<string, OutboxHandler>, private readonly now = () => new Date()) {
    if (typeof db.$transaction !== "function") throw Error("Outbox dispatcher requires a root Prisma client");
    if (handlers.size > 32) throw Error("Too many outbox handlers");
    this.handlers = new Map(handlers);
    for (const [topic, handler] of this.handlers) {
      if (!validTopic(topic) || typeof handler !== "function") throw Error("Invalid outbox handler");
    }
  }

  start() {
    if (this.stopped || this.timer) return;
    this.timer = setInterval(() => { void this.runBatch().catch(() => console.warn("Business outbox batch unavailable")); }, 15_000);
    this.timer.unref();
  }

  async stop() {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    await this.batch;
  }

  runBatch(): Promise<void> {
    if (this.batch) return this.batch;
    if (this.stopped) return Promise.resolve();
    this.batch = this.processBatch().finally(() => { this.batch = undefined; });
    return this.batch;
  }

  private async processBatch() {
    const now = this.now();
    // Expiry is ambiguous: do not reclaim an external effect automatically.
    const expired = await this.db.outboxEvent.findMany({
      where: { status: "processing", leaseUntil: { lte: now } },
      orderBy: [{ leaseUntil: "asc" }, { id: "asc" }], take: BATCH,
      select: { id: true, leaseToken: true }
    });
    for (const row of expired) {
      await this.db.outboxEvent.updateMany({
        where: { id: row.id, status: "processing", leaseToken: row.leaseToken, leaseUntil: { lte: now } },
        data: { status: "uncertain", leaseToken: null, leaseUntil: null }
      });
    }
    if (this.stopped || this.handlerRunning || !this.handlers.size) return;
    const rows = await this.db.outboxEvent.findMany({
      where: { status: "pending", topic: { in: [...this.handlers.keys()] }, nextAttemptAt: { lte: now } },
      orderBy: [{ nextAttemptAt: "asc" }, { createdAt: "asc" }, { id: "asc" }], take: BATCH
    });
    for (const row of rows) {
      if (this.stopped || this.handlerRunning) break;
      const handler = this.handlers.get(row.topic);
      if (!handler) continue;
      const started = this.now();
      const where = { id: row.id, status: "pending", topic: row.topic, reference: row.reference, attempts: row.attempts, nextAttemptAt: { lte: started } };
      if (!/^[a-f0-9]{64}$/.test(row.id) || !validReference(row.reference) || !Number.isInteger(row.attempts) || row.attempts < 0 || row.attempts >= MAX_ATTEMPTS) {
        await this.db.outboxEvent.updateMany({ where, data: { status: "uncertain" } });
        continue;
      }
      const leaseToken = randomUUID();
      const leaseUntil = new Date(started.getTime() + LEASE_MS);
      const claimed = await this.db.outboxEvent.updateMany({ where, data: { status: "processing", attempts: { increment: 1 }, leaseToken, leaseUntil } });
      if (claimed.count !== 1) continue;
      const attempt = row.attempts + 1;
      let result: DispatchResult = "uncertain";
      // A delayed claim acknowledgement must not start work without enough lease time.
      if (!this.stopped && this.now().getTime() + HANDLER_MS < leaseUntil.getTime()) {
        result = await this.invoke(handler, { id: row.id, topic: row.topic, reference: row.reference, attempt });
      }
      const finished = this.now();
      const status = result === "retry" ? (attempt < MAX_ATTEMPTS ? "pending" : "dead") : result;
      await this.db.outboxEvent.updateMany({
        where: { id: row.id, status: "processing", leaseToken, leaseUntil: { gt: finished } },
        data: { status, leaseToken: null, leaseUntil: null, ...(status === "pending" ? { nextAttemptAt: new Date(finished.getTime() + 1000 * 2 ** (attempt - 1)) } : {}) }
      });
    }
  }

  private async invoke(handler: OutboxHandler, event: Parameters<OutboxHandler>[0]): Promise<DispatchResult> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    this.handlerRunning = true;
    const task = Promise.resolve().then(() => handler(Object.freeze(event), controller.signal)).then(
      result => result === "completed" || result === "retry" ? result : "uncertain" as const,
      () => "uncertain" as const
    ).finally(() => { this.handlerRunning = false; });
    try {
      return await Promise.race([task, new Promise<DispatchResult>(resolve => {
        timer = setTimeout(() => { resolve("uncertain"); controller.abort(); }, HANDLER_MS);
      })]);
    } finally { if (timer) clearTimeout(timer); }
  }
}
