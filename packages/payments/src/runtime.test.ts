import { describe, expect, it } from "vitest";
import Stripe from "stripe";
import { createPaymentProvider, MockPaymentProvider, StripePaymentProvider } from "./index.js";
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
    const payload=JSON.stringify({id:"evt_fixture",type:"checkout.session.completed",data:{object:{metadata:{orderId:"order-1"},amount_total:500,currency:"usd"}}});
    const signature=sdk.webhooks.generateTestHeaderString({payload,secret});
    expect(await provider.verifyWebhook(Buffer.from(payload),signature)).toMatchObject({type:"payment.succeeded",orderId:"order-1",providerEventId:"evt_fixture",amount:500,currency:"USD"});
    await expect(provider.verifyWebhook(payload+" ",signature)).rejects.toThrow();
    await expect(new StripePaymentProvider("fixture-key").verifyWebhook(payload,signature)).rejects.toThrow("STRIPE_WEBHOOK_SECRET");
  });
});
