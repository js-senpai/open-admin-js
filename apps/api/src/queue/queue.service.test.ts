import { BadRequestException, ServiceUnavailableException } from "@nestjs/common";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({
  add: vi.fn(), getJobCounts: vi.fn(), waitUntilReady: vi.fn(), on: vi.fn(), close: vi.fn()
}));
vi.mock("bullmq", () => ({ Queue: class { add = mock.add; getJobCounts = mock.getJobCounts; waitUntilReady = mock.waitUntilReady; on = mock.on; close = mock.close; } }));
import { QueueService } from "./queue.service";
const originalRedisUrl = process.env.REDIS_URL;
const key = "123e4567-e89b-42d3-a456-426614174000";
const recent = [{ id: "job_1", name: "maintenance.sync", status: "completed" }];
function fixture() {
  const create = vi.fn().mockResolvedValue({});
  const service = new QueueService({ jobLog: { create, findMany: async () => recent, findUnique: async () => ({name:"maintenance.sync",status:"queued"}) } } as never);
  return { service, create };
}
describe("QueueService", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    process.env.REDIS_URL = "redis://localhost:6379";
    mock.waitUntilReady.mockResolvedValue({});
    mock.add.mockResolvedValue({});
    mock.getJobCounts.mockResolvedValue({active:1});
  });
  afterEach(() => {
    if (originalRedisUrl === undefined) delete process.env.REDIS_URL;
    else process.env.REDIS_URL = originalRedisUrl;
  });
  it("degrades gracefully when Redis is not configured", async () => {
    delete process.env.REDIS_URL;
    const {service} = fixture();
    await expect(service.getStats()).resolves.toEqual({
      counts: {active:0,waiting:0,completed:0,failed:0,delayed:0}, availability:"disabled", recent
    });
    await expect(service.dispatch("user_1")).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
  it("retains database history on Redis failure and does not enqueue after readiness failure", async () => {
    const {service,create} = fixture();
    mock.waitUntilReady.mockRejectedValue(new Error("private fixture"));
    await expect(service.getStats()).resolves.toMatchObject({availability:"unavailable",recent});
    await expect(service.dispatch("u1",key)).rejects.toMatchObject({response:{code:"QUEUE_UNAVAILABLE"}});
    expect(mock.add).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });
  it("does not submit a job if readiness resolves after the deadline", async () => {
    vi.useFakeTimers();
    try {
      const {service} = fixture();
      let ready!: (value: unknown) => void;
      mock.waitUntilReady.mockReturnValue(new Promise(resolve => { ready = resolve; }));
      const pending = service.dispatch("u1",key);
      const rejected = expect(pending).rejects.toMatchObject({response:{code:"QUEUE_UNAVAILABLE"}});
      await vi.advanceTimersByTimeAsync(5000);
      await rejected;
      ready({});
      await Promise.resolve();
      expect(mock.add).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });
  it("uses stable scoped IDs and does not fail after accepted enqueue if the log fails", async () => {
    const {service,create} = fixture();
    create.mockRejectedValue(new Error("database fixture"));
    const first = await service.dispatch("u1",key);
    expect(await service.dispatch("u1",key)).toEqual(first);
    expect((await service.dispatch("u2",key)).id).not.toBe(first.id);
    expect(mock.add).toHaveBeenCalledWith("maintenance.sync",expect.any(Object),expect.objectContaining({jobId:first.id,attempts:3}));
    expect(mock.on).toHaveBeenCalledWith("error",expect.any(Function));
  });
  it("rejects malformed IDs and reports ambiguous add failure generically", async () => {
    const {service,create} = fixture();
    await expect(service.dispatch("u1","a:b")).rejects.toBeInstanceOf(BadRequestException);
    expect(mock.add).not.toHaveBeenCalled();
    mock.add.mockRejectedValue(new Error("private fixture"));
    await expect(service.dispatch("u1",key)).rejects.toMatchObject({response:{code:"QUEUE_UNAVAILABLE"}});
    expect(create).not.toHaveBeenCalled();
  });
});
