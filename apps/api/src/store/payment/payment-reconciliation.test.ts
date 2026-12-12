import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const provider = vi.hoisted(() => ({ create: vi.fn(), retrieve: vi.fn(), refund: vi.fn(), constructEvent: vi.fn() }));
vi.mock("stripe", () => ({
  default: class {
    checkout = { sessions: { create: provider.create, retrieve: provider.retrieve } };
    refunds = { create: provider.refund };
    webhooks = { constructEvent: provider.constructEvent };
  }
}));
import { PaymentService } from "./payment.service";
import { createHash } from "node:crypto";

const buyer = {id:"buyer_1"};
const body = {idempotencyKey:"unique-checkout-key",items:[{productId:"p1",quantity:1}]};
const requestHash = createHash("sha256").update(JSON.stringify(body.items)).digest("hex");
const session = {id:"cs_test_1",status:"open",url:"https://checkout.example.test/1",amount_total:100,currency:"usd",metadata:{orderId:"order_1"}};
const envNames = ["OPENADMIN_COMMERCE_ENABLED","STRIPE_SECRET_KEY","STRIPE_WEBHOOK_SECRET","CHECKOUT_SUCCESS_URL","CHECKOUT_CANCEL_URL"] as const;
const original = Object.fromEntries(envNames.map(key=>[key,process.env[key]]));
function fixture() {
  const order = {id:"order_1",status:"pending",checkoutSessionId:null as string|null,paymentIntentId:null as string|null,
    checkoutRequestHash:requestHash,createdAt:new Date(),currency:"USD",total:100,email:null,items:[{name:"Item",quantity:1,price:100}]};
  const orderModel = {
    findUnique: vi.fn(async ({where}: {where:{paymentIntentId?:string}}) =>
      where.paymentIntentId && where.paymentIntentId !== order.paymentIntentId ? null : {...order}),
    updateMany: vi.fn(async ({where,data}: {where:Record<string,unknown>;data:Partial<typeof order>}) => {
      for (const [field,value] of Object.entries(where)) {
        const current = order[field as keyof typeof order];
        if (value && typeof value === "object" && "in" in value && Array.isArray(value.in)) {
          if (!value.in.includes(current)) return {count:0};
        } else if (current !== value) return {count:0};
      }
      Object.assign(order,data);
      return {count:1};
    })
  };
  const logs: string[] = [];
  const transactions: string[] = [];
  const tx = {
    order:orderModel,
    webhookLog:{create:vi.fn(async ({data}:{data:{providerEventId:string}})=>{logs.push(data.providerEventId);})},
    transaction:{create:vi.fn(async ({data}:{data:{status:string}})=>{transactions.push(data.status);})},
    auditLog:{create:vi.fn(async ()=>({}))}
  };
  const prisma = {
    ...tx,
    $transaction: async (run:(client:typeof tx)=>Promise<unknown>) => {
      const snapshot = {...order}, logLength=logs.length, transactionLength=transactions.length;
      try { return await run(tx); } catch (error) { Object.assign(order,snapshot); logs.length=logLength; transactions.length=transactionLength; throw error; }
    }
  };
  return {service:new PaymentService(prisma as never),order,orderModel,logs,transactions};
}
function webhook(type:string, object:unknown, id="evt_fixture") {
  provider.constructEvent.mockReturnValue({id,type,livemode:false,data:{object}});
}
describe("test-mode payment reconciliation",()=>{
  beforeEach(()=>{
    vi.resetAllMocks();
    process.env.OPENADMIN_COMMERCE_ENABLED="1";
    // Synthetic keys are consumed exclusively by the mocked Stripe constructor.
    process.env.STRIPE_SECRET_KEY="sk_test_"+"fixture";
    process.env.STRIPE_WEBHOOK_SECRET="fixture";
    process.env.CHECKOUT_SUCCESS_URL="https://example.test/success";
    process.env.CHECKOUT_CANCEL_URL="https://example.test/cancel";
    provider.create.mockResolvedValue(session);
    provider.retrieve.mockResolvedValue(session);
  });
  afterEach(()=>{
    for(const key of envNames) { const value=original[key]; if(value===undefined)delete process.env[key]; else process.env[key]=value; }
  });
  it("rejects a provider session whose amount does not match the durable order",async()=>{
    const {service,orderModel}=fixture();
    provider.create.mockResolvedValue({...session,amount_total:1});
    await expect(service.createCheckout(body,buyer)).rejects.toThrow("reconciliation");
    expect(orderModel.updateMany).not.toHaveBeenCalled();
  });
  it("does not return a URL if another session won the durable link",async()=>{
    const {service,order,orderModel}=fixture();
    orderModel.updateMany.mockImplementationOnce(async()=>{order.checkoutSessionId="cs_test_other";return {count:0};});
    await expect(service.createCheckout(body,buyer)).rejects.toThrow("reconciliation");
    expect(provider.create).toHaveBeenCalledTimes(1);
  });
  it("reuses the same provider key following a failed database link",async()=>{
    const {service,order,orderModel}=fixture();
    orderModel.updateMany.mockRejectedValueOnce(new Error("private DB failure"));
    await expect(service.createCheckout(body,buyer)).rejects.toThrow("reconciliation");
    await expect(service.createCheckout(body,buyer)).resolves.toEqual({orderId:order.id,checkoutUrl:session.url});
    expect(provider.create.mock.calls.map(call=>call[1])).toEqual([{idempotencyKey:"checkout-order_1"},{idempotencyKey:"checkout-order_1"}]);
    expect(order.checkoutSessionId).toBe(session.id);
  });
  it("rejects an incompatible retrieved session without creating a new one",async()=>{
    const {service,order}=fixture();
    order.checkoutSessionId=session.id;
    provider.retrieve.mockResolvedValue({...session,metadata:{orderId:"other"}});
    await expect(service.createCheckout(body,buyer)).rejects.toThrow("reconciliation");
    expect(provider.create).not.toHaveBeenCalled();
  });
  it("rolls back early known-order refund receipt, then applies it after payment linkage",async()=>{
    const {service,order,logs,transactions}=fixture();
    const charge={id:"ch_1",payment_intent:"pi_1",amount_refunded:100,currency:"usd",metadata:{orderId:order.id}};
    webhook("charge.refunded",charge);
    await expect(service.handleWebhook("stripe",Buffer.from("fixture"),"sig")).rejects.toThrow("reconciled");
    expect(logs).toEqual([]);
    expect(transactions).toEqual([]);
    order.status="paid";order.paymentIntentId="pi_1";
    await expect(service.handleWebhook("stripe",Buffer.from("fixture"),"sig")).resolves.toEqual({received:true});
    expect(order.status).toBe("refunded");
    expect(logs).toEqual(["evt_fixture"]);
    expect(transactions).toEqual(["refunded"]);
  });
  it("does not commit an incompatible paid event as processed",async()=>{
    const {service,order,logs,transactions}=fixture();
    order.checkoutSessionId=session.id;order.status="cancelled";
    webhook("checkout.session.completed",{...session,payment_status:"paid",payment_intent:"pi_1"});
    await expect(service.handleWebhook("stripe",Buffer.from("fixture"),"sig")).rejects.toThrow("reconciliation");
    expect(logs).toEqual([]);
    expect(transactions).toEqual([]);
  });
  it("retains refund_pending and never resubmits after ambiguous provider failure",async()=>{
    const {service,order}=fixture();
    order.status="paid";order.paymentIntentId="pi_1";
    provider.refund.mockRejectedValue(new Error("private provider fixture"));
    await expect(service.refundOrder(order.id,"actor_1")).rejects.toThrow("pending reconciliation");
    expect(order.status).toBe("refund_pending");
    await expect(service.refundOrder(order.id,"actor_1")).resolves.toEqual({ok:true,status:"refund_pending"});
    expect(provider.refund).toHaveBeenCalledTimes(1);
  });
});
