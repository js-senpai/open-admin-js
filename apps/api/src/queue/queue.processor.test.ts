import { describe, expect, it, vi } from "vitest";
import { QueueProcessor } from "./queue.processor";
import { dispatchJobId } from "./queue-policy";
const id = dispatchJobId("u1","123e4567-e89b-42d3-a456-426614174000");
const job = {id,name:"maintenance.sync",data:{initiatedBy:"u1",at:"2026-01-01T00:00:00.000Z",secret:"not logged"},attemptsMade:0,opts:{attempts:3},timestamp:1};
function fixture() {
  const rows = new Map<string, {id:string; name:string; status:string}>();
  const create = vi.fn(async ({data}: {data:{id:string;name:string;status:string}}) => {
    if(rows.has(data.id)) throw Object.assign(new Error("duplicate"),{code:"P2002"});
    rows.set(data.id,data);return data;
  });
  const findUnique = vi.fn(async ({where}: {where:{id:string}}) => rows.get(where.id) ?? null);
  return {processor:new QueueProcessor({jobLog:{create,findUnique}} as never),rows,create};
}
describe("maintenance worker",()=>{
  it("rejects unknown jobs and invalid payload without DB writes",async()=>{
    const {processor,create}=fixture();
    await expect(processor.process({...job,name:"arbitrary"} as never)).rejects.toThrow("Unsupported");
    await expect(processor.process({...job,data:{}} as never)).rejects.toThrow("Invalid");
    expect(create).not.toHaveBeenCalled();
  });
  it("records one completion under concurrent processing and replay",async()=>{
    const {processor,rows}=fixture();
    await Promise.all([processor.process(job as never),processor.process(job as never)]);
    await processor.process({...job,attemptsMade:1} as never);
    expect([...rows.values()].filter(row=>row.status==="completed")).toHaveLength(1);
    expect([...rows.values()].filter(row=>row.status==="processing")).toHaveLength(1);
    expect(JSON.stringify([...rows.values()])).not.toContain("not logged");
  });
  it("records retrying and terminal failure without raw error",async()=>{
    const {processor,rows,create}=fixture();
    create.mockRejectedValueOnce(new Error("private fixture"));
    await expect(processor.process(job as never)).rejects.toThrow("Maintenance job failed");
    create.mockRejectedValueOnce(new Error("private fixture"));
    await expect(processor.process({...job,attemptsMade:2} as never)).rejects.toThrow("Maintenance job failed");
    expect([...rows.values()].map(row=>row.status)).toEqual(["retrying","failed"]);
    expect(JSON.stringify([...rows.values()])).not.toContain("private fixture");
  });
});
