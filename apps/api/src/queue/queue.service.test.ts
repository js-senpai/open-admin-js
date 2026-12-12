import { BadRequestException, ServiceUnavailableException } from "@nestjs/common";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({
  add: vi.fn(), getJobCounts: vi.fn(), waitUntilReady: vi.fn(), on: vi.fn(), close: vi.fn()
}));
vi.mock("bullmq", () => ({ Queue: class { add = mock.add; getJobCounts = mock.getJobCounts; waitUntilReady = mock.waitUntilReady; on = mock.on; close = mock.close; } }));
import { QueueService } from "./queue.service";
import { dispatchJobId, eventLogId } from "./queue-policy";

const originalRedisUrl = process.env.REDIS_URL;
const key = "123e4567-e89b-42d3-a456-426614174000";
const recent = [{ id: "job_1", name: "maintenance.sync", status: "completed" }];
const intentName = "maintenance.sync.intent";
type Row = { id: string; name: string; status: string; payload?: unknown; updatedAt?: Date };
function fixture() {
  const rows = new Map<string, Row>();
  const create = vi.fn(async ({data}: {data:Row}) => {
    if (rows.has(data.id)) throw Object.assign(new Error("duplicate"), {code:"P2002"});
    rows.set(data.id,data);
    return data;
  });
  const findUnique = vi.fn(async ({where}: {where:{id:string}}) => rows.get(where.id) ?? null);
  const findMany = vi.fn(async (args: {where?:{name?:string;status?:string}}) =>
    args.where?.name === intentName ? [...rows.values()].filter(r=>r.name===intentName&&r.status==="outbox.pending") : recent);
  const updateMany = vi.fn(async ({where,data}: {where:{id:string;name:string;status:string};data:Partial<Row>}) => {
    const row = rows.get(where.id);
    if (!row || row.name!==where.name || row.status!==where.status) return {count:0};
    rows.set(row.id,{...row,...data});
    return {count:1};
  });
  const service = new QueueService({ jobLog: { create, findMany, findUnique, updateMany } } as never);
  return { service, create, rows, findMany };
}
const intentId = (user="u1") => eventLogId(dispatchJobId(user,key),"intent");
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
    const {service,rows} = fixture();
    await expect(service.getStats()).resolves.toEqual({
      counts: {active:0,waiting:0,completed:0,failed:0,delayed:0}, availability:"disabled", recent
    });
    await expect(service.dispatch("user_1")).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(rows.size).toBe(0);
  });
  it("retains the durable intent on readiness failure and retries it later", async () => {
    const {service,rows} = fixture();
    mock.waitUntilReady.mockRejectedValue(new Error("private fixture"));
    await expect(service.getStats()).resolves.toMatchObject({availability:"unavailable",recent});
    await expect(service.dispatch("u1",key)).rejects.toMatchObject({response:{code:"QUEUE_UNAVAILABLE"}});
    expect(mock.add).not.toHaveBeenCalled();
    expect(rows.get(intentId())).toMatchObject({name:intentName,status:"outbox.pending"});
    mock.waitUntilReady.mockResolvedValue({});
    await service.reconcilePending();
    expect(mock.add).toHaveBeenCalledTimes(1);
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
  it("never submits to Redis if persisting the intent fails", async () => {
    const {service,create} = fixture();
    create.mockRejectedValueOnce(new Error("database fixture"));
    await expect(service.dispatch("u1",key)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(mock.add).not.toHaveBeenCalled();
  });
  it("preserves one original payload per scoped key and tolerates a queued log failure", async () => {
    const {service,create,rows} = fixture();
    mock.add.mockImplementationOnce(async () => {
      expect(rows.get(intentId())).toMatchObject({status:"outbox.pending"});
      create.mockRejectedValueOnce(new Error("database fixture"));
      return {};
    });
    const first = await service.dispatch("u1",key);
    const original = mock.add.mock.calls[0]?.[1];
    expect(await service.dispatch("u1",key)).toEqual(first);
    expect(mock.add.mock.calls[1]?.[1]).toEqual(original);
    expect((await service.dispatch("u2",key)).id).not.toBe(first.id);
    expect(mock.add).toHaveBeenCalledWith("maintenance.sync",expect.any(Object),expect.objectContaining({jobId:first.id,attempts:3}));
    expect(mock.on).toHaveBeenCalledWith("error",expect.any(Function));
    expect([...rows.values()].filter(r=>r.name===intentName)).toHaveLength(2);
  });
  it("rejects malformed IDs and preserves intent on an ambiguous add", async () => {
    const {service,rows} = fixture();
    await expect(service.dispatch("u1","a:b")).rejects.toBeInstanceOf(BadRequestException);
    expect(mock.add).not.toHaveBeenCalled();
    mock.add.mockRejectedValue(new Error("private fixture"));
    await expect(service.dispatch("u1",key)).rejects.toMatchObject({response:{code:"QUEUE_UNAVAILABLE"}});
    expect(rows.get(intentId())?.status).toBe("outbox.pending");
  });
  it("replays acknowledged pending jobs but stops once a completion exists", async () => {
    const {service,rows} = fixture();
    const {id} = await service.dispatch("u1",key);
    await service.reconcilePending();
    expect(mock.add).toHaveBeenCalledTimes(2);
    const completed = eventLogId(id,"completed");
    rows.set(completed,{id:completed,name:"maintenance.sync",status:"completed"});
    await service.reconcilePending();
    expect(rows.get(intentId())?.status).toBe("outbox.completed");
    await service.dispatch("u1",key);
    expect(mock.add).toHaveBeenCalledTimes(2);
  });
  it("closes terminal failure without submitting it again", async () => {
    const {service,rows} = fixture();
    const {id} = await service.dispatch("u1",key);
    const failed = eventLogId(id,"failed-3");
    rows.set(failed,{id:failed,name:"maintenance.sync",status:"failed"});
    await service.reconcilePending();
    expect(rows.get(intentId())?.status).toBe("outbox.failed");
    await expect(service.dispatch("u1",key)).rejects.toMatchObject({response:{code:"QUEUE_TERMINAL_FAILURE"}});
    expect(mock.add).toHaveBeenCalledTimes(1);
  });
  it("does not relay corrupted intents or overlap local reconciliation", async () => {
    const {service,rows,findMany} = fixture();
    rows.set(intentId(),{id:intentId(),name:intentName,status:"outbox.pending",payload:{queueJobId:"unexpected"}});
    await Promise.all([service.reconcilePending(),service.reconcilePending()]);
    expect(findMany).toHaveBeenCalledTimes(1);
    expect(mock.add).not.toHaveBeenCalled();
    expect(rows.get(intentId())?.status).toBe("outbox.invalid");
  });
  it("returns only non-sensitive telemetry columns in recent job history", async () => {
    const { service, findMany } = fixture();
    await service.getStats();
    expect(findMany).toHaveBeenCalledWith({
      orderBy: { createdAt: "desc" }, take: 10,
      select: { id: true, name: true, status: true, createdAt: true }
    });
  });

});
