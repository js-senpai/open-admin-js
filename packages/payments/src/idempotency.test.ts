import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MockPaymentProvider, StripePaymentProvider } from "./index.js";
import { MockReplayCache, providerOperationKey } from "./idempotency.js";

const mocks=vi.hoisted(()=>({create:vi.fn(),refund:vi.fn(),construct:vi.fn(),init:vi.fn()}));
vi.mock("stripe",()=>({default:class {
  constructor(){mocks.init();}
  checkout={sessions:{create:mocks.create}};
  refunds={create:mocks.refund};
  webhooks={constructEvent:mocks.construct};
}}));
const key="fixture-operation-123";
const checkout={orderId:"order-1",lineItems:[{name:"Product",unitAmount:500,quantity:1}],currency:"USD",successUrl:"https://example.test/success",cancelUrl:"https://example.test/cancel"};
const refund={providerTransactionId:"pi_fixture",amount:200};
beforeEach(()=>{
  vi.resetAllMocks();
  vi.stubEnv("NODE_ENV","test");
  mocks.create.mockResolvedValue({id:"cs_fixture",url:"https://example.test/checkout"});
  mocks.refund.mockResolvedValue({id:"re_fixture",amount:200,status:"succeeded"});
});
afterEach(()=>vi.unstubAllEnvs());

describe("payment SDK idempotency",()=>{
  it("forwards stable operation-scoped Stripe request options, not metadata",async()=>{
    const provider=new StripePaymentProvider("fixture-key");
    await provider.createCheckout({...checkout,idempotencyKey:key});
    await new StripePaymentProvider("fixture-key").createCheckout({...checkout,idempotencyKey:key});
    await provider.refund({...refund,idempotencyKey:key});
    const checkoutKey=providerOperationKey("checkout",key);
    const refundKey=providerOperationKey("refund",key);
    expect(checkoutKey).not.toBe(refundKey);
    expect(mocks.create.mock.calls.map(call=>call[1])).toEqual([{idempotencyKey:checkoutKey},{idempotencyKey:checkoutKey}]);
    expect(mocks.refund.mock.calls[0]?.[1]).toEqual({idempotencyKey:refundKey});
    expect(mocks.create.mock.calls[0]?.[0]).not.toHaveProperty("idempotencyKey");
    expect(mocks.create.mock.calls[0]?.[0].metadata).toEqual({orderId:"order-1"});
    expect(mocks.refund.mock.calls[0]?.[0]).not.toHaveProperty("idempotencyKey");
  });
  it("rejects invalid supplied keys before Stripe initialization",async()=>{
    const provider=new StripePaymentProvider("fixture-key"),mock=new MockPaymentProvider();
    for(const value of ["","short","x".repeat(129),"contains space here","mail@example.test","line\nfeed-invalid",null,42]){
      const idempotencyKey=value as unknown as string;
      for(const p of [provider,mock]){
        await expect(p.createCheckout({...checkout,idempotencyKey})).rejects.toThrow("Invalid idempotency key");
        await expect(p.refund({...refund,idempotencyKey})).rejects.toThrow("Invalid idempotency key");
      }
    }
    expect(mocks.init).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.refund).not.toHaveBeenCalled();
  });
  it("does not change the key or automatically resubmit after a provider error",async()=>{
    const provider=new StripePaymentProvider("fixture-key");
    mocks.refund.mockRejectedValueOnce(Error("fixture response lost"));
    await expect(provider.refund({...refund,idempotencyKey:key})).rejects.toThrow();
    expect(mocks.refund).toHaveBeenCalledTimes(1);
    await provider.refund({...refund,idempotencyKey:key});
    expect(mocks.refund.mock.calls[0]?.[1]).toEqual(mocks.refund.mock.calls[1]?.[1]);
  });
  it("keeps the same provider key for changed parameters so Stripe can reject misuse",async()=>{
    const provider=new StripePaymentProvider("fixture-key");
    await provider.refund({...refund,idempotencyKey:key});
    mocks.refund.mockRejectedValueOnce(Error("fixture parameter conflict"));
    await expect(provider.refund({...refund,amount:300,idempotencyKey:key})).rejects.toThrow("parameter conflict");
    expect(mocks.refund.mock.calls[0]?.[1]).toEqual(mocks.refund.mock.calls[1]?.[1]);
  });
  it("preserves legacy unkeyed Stripe calls",async()=>{
    const provider=new StripePaymentProvider("fixture-key");
    await provider.createCheckout(checkout);
    await provider.refund(refund);
    expect(mocks.create.mock.calls[0]).toHaveLength(1);
    expect(mocks.refund.mock.calls[0]).toHaveLength(1);
  });
  it("replays concurrent mock checkout and returns a defensive result",async()=>{
    const provider=new MockPaymentProvider();
    const input={...checkout,idempotencyKey:key,metadata:{b:"2",a:"1"}};
    const [first,second]=await Promise.all([provider.createCheckout(input),provider.createCheckout({...input,metadata:{a:"1",b:"2"}})]);
    expect(first).toEqual(second);
    expect(first).not.toBe(second);
    const original=second.checkoutUrl;
    first.checkoutUrl="https://changed.example.test";
    expect((await provider.createCheckout(input)).checkoutUrl).toBe(original);
    await expect(provider.createCheckout({...input,lineItems:[{name:"Product",unitAmount:501,quantity:1}]})).rejects.toThrow("Idempotency key conflict");
  });
  it("replays mock partial and full refunds without merging distinct operations",async()=>{
    const provider=new MockPaymentProvider();
    const partial=await provider.refund({...refund,idempotencyKey:key});
    expect(await provider.refund({...refund,reason:"requested_by_customer",idempotencyKey:key})).toEqual(partial);
    await expect(provider.refund({providerTransactionId:refund.providerTransactionId,idempotencyKey:key})).rejects.toThrow("Idempotency key conflict");
    const full=await provider.refund({providerTransactionId:refund.providerTransactionId,idempotencyKey:"other-operation-123"});
    expect(full.providerRefundId).not.toBe(partial.providerRefundId);
    await provider.createCheckout({...checkout,idempotencyKey:key});
    expect(await provider.refund({...refund,idempotencyKey:key})).toEqual(partial);
  });
  it("keeps unkeyed mock submissions independent even in the same millisecond",async()=>{
    const provider=new MockPaymentProvider();
    const [a,b]=await Promise.all([provider.createCheckout(checkout),provider.createCheckout(checkout)]);
    expect(a.providerSessionId).not.toBe(b.providerSessionId);
    const [c,d]=await Promise.all([provider.refund(refund),provider.refund(refund)]);
    expect(c.providerRefundId).not.toBe(d.providerRefundId);
  });
  it("fails closed at mock capacity without dropping prior keys",()=>{
    const cache=new MockReplayCache<{id:string}>(1);
    const create=vi.fn(()=>({id:"first"}));
    expect(cache.run("a","payload",create)).toEqual({id:"first"});
    expect(()=>cache.run("b","payload",create)).toThrow("Mock idempotency capacity reached");
    expect(cache.run("a","payload",create)).toEqual({id:"first"});
    expect(create).toHaveBeenCalledTimes(1);
  });
});
