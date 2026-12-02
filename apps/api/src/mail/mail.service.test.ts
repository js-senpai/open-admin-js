import { beforeEach, describe, expect, it, vi } from "vitest";
import { ConfigService } from "@nestjs/config";
const transport=vi.hoisted(()=>({send:vi.fn()}));
vi.mock("@openadminjs/mail",()=>({createMailDriver:()=>transport}));
import { MailService } from "./mail.service";

function fixture() {
  const ids=new Set<string>();
  const create=vi.fn(async ({data}:{data:{id:string}})=>{
    if(ids.has(data.id))throw Object.assign(new Error("duplicate fixture"),{code:"P2002"});
    ids.add(data.id);
    return data;
  });
  const db={jobLog:{create,updateMany:vi.fn().mockResolvedValue({count:1})}};
  const config=new ConfigService({SMTP_HOST:"smtp.example.test",APP_URL:"https://example.test",APP_NAME:"Fixture"});
  return {service:new MailService(config,db as never),create};
}
describe("built-in mail operations",()=>{
  beforeEach(()=>{vi.resetAllMocks();transport.send.mockResolvedValue({messageId:"fixture",accepted:["recipient@example.test"]});});
  it("does not resubmit a reset or verification token and uses the correct reset expiry",async()=>{
    const {service}=fixture();
    await service.sendPasswordReset("recipient@example.test","Fixture","fixture-reset-token");
    await expect(service.sendPasswordReset("recipient@example.test","Fixture","fixture-reset-token")).rejects.toThrow("already claimed");
    await service.sendEmailVerification("recipient@example.test","Fixture","fixture-reset-token");
    expect(transport.send).toHaveBeenCalledTimes(2);
    expect(transport.send.mock.calls[0]?.[0]).toMatchObject({data:{expiresIn:"30 minutes"}});
  });
  it("keys order confirmation and refund separately regardless of changed display data",async()=>{
    const {service}=fixture();
    await service.sendOrderConfirmation("recipient@example.test","First","order_1",100,"USD");
    await expect(service.sendOrderConfirmation("other@example.test","Second","order_1",200,"USD")).rejects.toThrow("already claimed");
    await service.sendRefundNotification("recipient@example.test","First","order_1",100,"USD");
    expect(transport.send).toHaveBeenCalledTimes(2);
  });
  it("preserves generic send and legacy welcome, but allows keyed welcome",async()=>{
    const {service,create}=fixture();
    await service.send({to:"recipient@example.test",subject:"Fixture"});
    await service.sendWelcome("recipient@example.test","Fixture");
    expect(create).not.toHaveBeenCalled();
    await service.sendWelcome("recipient@example.test","Fixture","user_1");
    await expect(service.sendWelcome("recipient@example.test","Fixture","user_1")).rejects.toThrow("already claimed");
    expect(transport.send).toHaveBeenCalledTimes(3);
  });
});
