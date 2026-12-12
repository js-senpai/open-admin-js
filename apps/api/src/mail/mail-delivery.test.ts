import { describe, expect, it, vi } from "vitest";
import { deliverMailOnce, mailDeliveryId } from "./mail-delivery";

function fixture() {
  const rows = new Map<string, {id:string;name:string;status:string}>();
  const create = vi.fn(async ({data}: {data:{id:string;name:string;status:string}}) => {
    if (rows.has(data.id)) throw Object.assign(new Error("duplicate fixture"), {code:"P2002"});
    rows.set(data.id,{...data});
    return data;
  });
  const updateMany = vi.fn(async ({where,data}: {where:{id:string;name:string;status:string};data:{status:string}}) => {
    const row=rows.get(where.id);
    if(!row||row.name!==where.name||row.status!==where.status)return {count:0};
    row.status=data.status;return {count:1};
  });
  const db={jobLog:{create,updateMany}};
  const send=vi.fn().mockResolvedValue({messageId:"private-provider-id",accepted:["private@example.test"]});
  const run=(kind:"password-reset"|"order-confirmation"="password-reset",key="private-fixture-token",simulated=false) =>
    deliverMailOnce(db as never,kind,key,simulated,send);
  return {rows,create,updateMany,send,run};
}
describe("durable mail claims",()=>{
  it("submits once under concurrent duplicate requests and records no message content",async()=>{
    const {run,send,rows}=fixture();
    const results=await Promise.allSettled([run(),run(),run()]);
    expect(results.filter(r=>r.status==="fulfilled")).toHaveLength(1);
    expect(send).toHaveBeenCalledTimes(1);
    expect([...rows.values()]).toEqual([{id:mailDeliveryId("password-reset","private-fixture-token"),name:"mail.password-reset",status:"mail.accepted"}]);
    const serialized=JSON.stringify([...rows.values()]);
    for(const value of ["private-fixture-token","private-provider-id","private@example.test"])expect(serialized).not.toContain(value);
  });
  it("keeps different operation kinds and logical keys independent",async()=>{
    const {run,send}=fixture();
    await run();await run("password-reset","different");await run("order-confirmation");
    expect(send).toHaveBeenCalledTimes(3);
  });
  it("never sends if claim persistence fails or has unknown outcome",async()=>{
    const {run,send,create}=fixture();
    create.mockRejectedValueOnce(new Error("private DB fixture"));
    await expect(run()).rejects.toThrow("Mail submission unavailable");
    expect(send).not.toHaveBeenCalled();
  });
  it("does not send after an ambiguous claim that actually committed",async()=>{
    const {run,send,create,rows}=fixture();
    create.mockImplementationOnce(async({data})=>{rows.set(data.id,{...data});throw Error("fixture response lost");});
    await expect(run()).rejects.toThrow("Mail submission unavailable");
    await expect(run()).rejects.toThrow("Mail operation already claimed");
    expect(send).not.toHaveBeenCalled();
    expect([...rows.values()][0]?.status).toBe("mail.sending");
  });
  it("does not retry ambiguous SMTP failure",async()=>{
    const {run,send,rows}=fixture();
    send.mockRejectedValueOnce(new Error("private SMTP response"));
    await expect(run()).rejects.toThrow("Mail delivery requires reconciliation");
    await expect(run()).rejects.toThrow("Mail operation already claimed");
    expect(send).toHaveBeenCalledTimes(1);
    expect([...rows.values()][0]?.status).toBe("mail.uncertain");
  });
  it("keeps a sending claim after post-send database failure and never resubmits",async()=>{
    const {run,send,rows,updateMany}=fixture();
    updateMany.mockRejectedValueOnce(new Error("private DB fixture"));
    await expect(run()).rejects.toThrow("Mail delivery requires reconciliation");
    expect([...rows.values()][0]?.status).toBe("mail.sending");
    await expect(run()).rejects.toThrow("Mail operation already claimed");
    expect(send).toHaveBeenCalledTimes(1);
  });
  it("treats zero accepted recipients as uncertain rather than successful",async()=>{
    const {run,send,rows}=fixture();
    send.mockResolvedValueOnce({messageId:"fixture",accepted:[]});
    await expect(run()).rejects.toThrow("Mail delivery requires reconciliation");
    expect([...rows.values()][0]?.status).toBe("mail.uncertain");
  });
  it("distinguishes development simulation from SMTP acceptance",async()=>{
    const {run,rows}=fixture();
    await run("password-reset","fixture",true);
    expect([...rows.values()][0]?.status).toBe("mail.simulated");
  });
  it("rejects an invalid operation key before claiming or sending",async()=>{
    const {run,create,send}=fixture();
    await expect(run("password-reset","")).rejects.toThrow("Invalid mail operation");
    await expect(run("password-reset","x".repeat(257))).rejects.toThrow("Invalid mail operation");
    expect(create).not.toHaveBeenCalled();expect(send).not.toHaveBeenCalled();
  });
});
