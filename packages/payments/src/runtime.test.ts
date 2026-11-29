import { describe, expect, it, vi, afterEach } from "vitest";
import Stripe from "stripe";
import { createPaymentProvider, MockPaymentProvider, StripePaymentProvider } from "./index.js";
afterEach(()=>vi.unstubAllEnvs());
const checkout={orderId:"order-1",lineItems:[{name:"Product",unitAmount:500,quantity:1}],currency:"USD",successUrl:"https://example.test/success",cancelUrl:"https://example.test/cancel"};
describe("payment providers",()=>{
  it("uses explicit provider config and rejects missing Stripe key",()=>{
    expect(createPaymentProvider()).toBeInstanceOf(MockPaymentProvider);
    expect(()=>createPaymentProvider("stripe")).toThrow("STRIPE_SECRET_KEY");
    expect(createPaymentProvider("stripe",{stripeSecretKey:"fixture-key"})).toBeInstanceOf(StripePaymentProvider);
  });
  it("characterizes mock checkout, valid/invalid webhook and refund",async()=>{
    const provider=new MockPaymentProvider();
    const result=await provider.createCheckout(checkout);
    expect(new URL(result.checkoutUrl).searchParams.get("orderId")).toBe("order-1");
    expect(new URL(result.checkoutUrl).searchParams.get("session")).toBe(result.providerSessionId);
    expect(await provider.verifyWebhook(Buffer.from(JSON.stringify({type:"payment.failed",id:"evt-1",orderId:"order-1",amount:500,currency:"USD"})),"fixture")).toMatchObject({type:"payment.failed",providerEventId:"evt-1",orderId:"order-1",amount:500});
    expect(await provider.verifyWebhook("not-json","fixture")).toMatchObject({type:"unknown",orderId:null});
    expect(await provider.refund({providerTransactionId:"tx",amount:200})).toMatchObject({amount:200,status:"succeeded"});
  });
  it("verifies actual Stripe signatures locally and maps events without network",async()=>{
    const secret="fixture-webhook-secret";
    const sdk=new Stripe("fixture-key");
    const provider=new StripePaymentProvider("fixture-key",secret);
    const payload=JSON.stringify({id:"evt_fixture",type:"checkout.session.completed",data:{object:{metadata:{orderId:"order-1"},amount_total:500,currency:"usd",payment_status:"paid"}}});
    const signature=sdk.webhooks.generateTestHeaderString({payload,secret});
    expect(await provider.verifyWebhook(Buffer.from(payload),signature)).toMatchObject({type:"payment.succeeded",orderId:"order-1",providerEventId:"evt_fixture",amount:500,currency:"USD"});
    await expect(provider.verifyWebhook(payload+" ",signature)).rejects.toThrow();
    await expect(new StripePaymentProvider("fixture-key").verifyWebhook(payload,signature)).rejects.toThrow("STRIPE_WEBHOOK_SECRET");
  });
});

describe("payment security boundaries",()=>{
  it("preserves existing query and fragment and replaces reserved query parameters",async()=>{
    const result=await new MockPaymentProvider().createCheckout({...checkout,successUrl:"https://example.test/success?source=shop&orderId=wrong#done"});
    const url=new URL(result.checkoutUrl);
    expect(url.searchParams.get("source")).toBe("shop");expect(url.searchParams.getAll("orderId")).toEqual(["order-1"]);expect(url.hash).toBe("#done");
  });
  it("never defaults malformed or missing mock events to success",async()=>{
    const provider=new MockPaymentProvider();
    for(const body of [{},{type:"payment.succeeded"},{type:"arbitrary",id:"evt",orderId:"order-1"},{type:"payment.succeeded",id:"evt",orderId:"order-1",amount:-1},null,[]]) {
      expect(await provider.verifyWebhook(JSON.stringify(body),"fixture")).toMatchObject({type:"unknown",orderId:null});
    }
  });
  it("blocks mock payment operations in production even after construction",async()=>{
    const provider=new MockPaymentProvider();vi.stubEnv("NODE_ENV","production");
    expect(()=>createPaymentProvider()).toThrow(/mock.*production/i);
    await expect(provider.createCheckout(checkout)).rejects.toThrow(/mock.*production/i);
    await expect(provider.verifyWebhook("{}","fixture")).rejects.toThrow(/mock.*production/i);
    await expect(provider.refund({providerTransactionId:"tx"})).rejects.toThrow(/mock.*production/i);
  });
  it("rejects invalid checkout and refund inputs",async()=>{
    const provider=new MockPaymentProvider();
    for(const patch of [{orderId:""},{currency:"USDx"},{lineItems:[]},{lineItems:[{name:"X",unitAmount:-1,quantity:1}]},{lineItems:[{name:"X",unitAmount:1,quantity:0}]},{successUrl:"javascript:alert(1)"},{cancelUrl:"https://user:pass@example.test"}]) await expect(provider.createCheckout({...checkout,...patch})).rejects.toThrow();
    for(const amount of [0,-1,1.5,Infinity]) await expect(provider.refund({providerTransactionId:"tx",amount})).rejects.toThrow();
    await expect(provider.refund({providerTransactionId:"tx",reason:"invalid"})).rejects.toThrow();
  });
  it("signed unpaid checkout is not a successful payment",async()=>{
    const secret="fixture-webhook-secret",sdk=new Stripe("fixture-key"),provider=new StripePaymentProvider("fixture-key",secret);
    const payload=JSON.stringify({id:"evt_unpaid",type:"checkout.session.completed",data:{object:{metadata:{orderId:"order-1"},amount_total:500,currency:"usd",payment_status:"unpaid"}}});
    expect(await provider.verifyWebhook(payload,sdk.webhooks.generateTestHeaderString({payload,secret}))).toMatchObject({type:"unknown"});
  });
});
