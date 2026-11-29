import { randomUUID } from "node:crypto";
import { Queue } from "bullmq";
import { describe, expect, it } from "vitest";
import { PrismaService } from "../common/prisma.service";
import { QueueService } from "./queue.service";
import { QueueProcessor } from "./queue.processor";
import { dispatchJobId, eventLogId, QUEUE_NAME } from "./queue-policy";

describe.skipIf(process.env.OPENADMIN_QUEUE_DB_TEST !== "1")("disposable Redis/PostgreSQL queue", () => {
  it("deduplicates concurrent submissions and persists one completion", async () => {
    const url = process.env.REDIS_URL;
    if (!url) throw new Error("Disposable Redis URL required");
    const observer = new Queue(QUEUE_NAME,{connection:{url,connectTimeout:3000,commandTimeout:5000,maxRetriesPerRequest:1,enableOfflineQueue:false}});
    observer.on("error", () => undefined);
    const prisma = new PrismaService();
    const service = new QueueService(prisma);
    const processor = new QueueProcessor(prisma);
    const key = randomUUID(), user = "queue-ci-fixture", id = dispatchJobId(user,key);
    const logIds = ["intent","queued","completed","processing-1","processing-2","processing-3","retrying-1","retrying-2","failed-3"].map(event=>eventLogId(id,event));
    try {
      await prisma.$connect();
      processor.onModuleInit();
      const results = await Promise.all([service.dispatch(user,key),service.dispatch(user,key)]);
      expect(results[0]).toEqual(results[1]);
      expect(results[0]?.id).toBe(id);
      await expect.poll(async () => (await prisma.jobLog.findUnique({where:{id:eventLogId(id,"completed")}}))?.status,{timeout:15000,interval:200}).toBe("completed");
      expect(await prisma.jobLog.count({where:{id:eventLogId(id,"completed")}})).toBe(1);
      expect(await prisma.jobLog.count({where:{id:eventLogId(id,"queued")}})).toBe(1);
      await expect.poll(async () => (await observer.getJob(id))?.getState(),{timeout:10000,interval:200}).toBe("completed");
      const jobs = await observer.getJobs(["completed"],0,-1);
      expect(jobs.filter(job=>job.id===id)).toHaveLength(1);
    } finally {
      try { await processor.onModuleDestroy(); }
      finally {
        try { await service.onModuleDestroy(); }
        finally {
          try { const job = await observer.getJob(id); await job?.remove(); }
          finally {
            try { await observer.close(); }
            finally { try { await prisma.jobLog.deleteMany({where:{id:{in:logIds}}}); } finally { await prisma.$disconnect(); } }
          }
        }
      }
    }
  }, 60000);
  it("recovers a lost Redis job from the durable intent after producer restart", async () => {
    const url = process.env.REDIS_URL;
    if (!url) throw new Error("Disposable Redis URL required");
    const observer = new Queue(QUEUE_NAME,{connection:{url,connectTimeout:3000,commandTimeout:5000,maxRetriesPerRequest:1,enableOfflineQueue:false}});
    observer.on("error", () => undefined);
    const prisma = new PrismaService();
    const producer = new QueueService(prisma);
    const restarted = new QueueService(prisma);
    const processor = new QueueProcessor(prisma);
    const key = randomUUID(), user = "queue-outbox-ci-fixture", id = dispatchJobId(user,key);
    const logIds = ["intent","queued","completed","processing-1","processing-2","processing-3","retrying-1","retrying-2","failed-3"].map(event=>eventLogId(id,event));
    try {
      await prisma.$connect();
      await producer.dispatch(user,key);
      expect((await prisma.jobLog.findUnique({where:{id:eventLogId(id,"intent")}}))?.status).toBe("outbox.pending");
      const job = await observer.getJob(id);
      expect(job).toBeDefined();
      await job?.remove();
      expect(await observer.getJob(id)).toBeUndefined();
      await restarted.reconcilePending();
      expect(await observer.getJob(id)).toBeDefined();
      processor.onModuleInit();
      await expect.poll(async () => (await prisma.jobLog.findUnique({where:{id:eventLogId(id,"completed")}}))?.status,{timeout:15000,interval:200}).toBe("completed");
      await restarted.reconcilePending();
      expect((await prisma.jobLog.findUnique({where:{id:eventLogId(id,"intent")}}))?.status).toBe("outbox.completed");
      expect(await prisma.jobLog.count({where:{id:eventLogId(id,"completed")}})).toBe(1);
    } finally {
      try { await processor.onModuleDestroy(); }
      finally {
        try { await producer.onModuleDestroy(); await restarted.onModuleDestroy(); }
        finally {
          try { const job = await observer.getJob(id); await job?.remove(); }
          finally {
            try { await observer.close(); }
            finally { try { await prisma.jobLog.deleteMany({where:{id:{in:logIds}}}); } finally { await prisma.$disconnect(); } }
          }
        }
      }
    }
  }, 60000);
});
