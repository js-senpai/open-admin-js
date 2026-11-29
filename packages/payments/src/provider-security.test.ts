import { beforeEach, describe, expect, it, vi } from "vitest";
import { StripePaymentProvider } from "./index.js";
const mocks=vi.hoisted(()=>({create:vi.fn(),refund:vi.fn(),construct:vi.fn()}));
vi.mock("stripe",()=>({default:class {checkout={sessions:{create:mocks.create}};refunds={create:mocks.refund};webhooks={constructEvent:mocks.construct};}}));
const checkout={orderId:"order-1",lineItems:[{name:"Product",unitAmount:500,quantity:1}],currency:"USD",successUrl:"https://example.test/success",cancelUrl:"https://example.test/cancel"};
beforeEach(()=>{vi.resetAllMocks();mocks.create.mockResolvedValue({id:"cs_fixture",url:"https://example.test/checkout"});mocks.refund.mockResolvedValue({id:"re_fixture",amount:200,status:"succeeded"});});
describe("Stripe adapter request and event boundaries",()=>{
  it("reserves orderId for both session and payment intent",async()=>{
    const provider=new StripePaymentProvider("fixture-key");
    await provider.createCheckout({...checkout,metadata:{orderId:"wrong",source:"fixture"}});
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({metadata:{orderId:"order-1",source:"fixture"},payment_intent_data:{metadata:{orderId:"order-1",source:"fixture"}}}));
  });
  it("rejects invalid checkout before SDK and fails missing session URL",async()=>{
    const provider=new StripePaymentProvider("fixture-key");
    await expect(provider.createCheckout({...checkout,lineItems:[]})).rejects.toThrow();expect(mocks.create).not.toHaveBeenCalled();
    mocks.create.mockResolvedValueOnce({id:"cs_fixture",url:null});
    await expect(provider.createCheckout(checkout)).rejects.toThrow(/checkout/i);
  });
  it("rejects zero and invalid refund before SDK; omitted amount remains full refund",async()=>{
    const provider=new StripePaymentProvider("fixture-key");
    await expect(provider.refund({providerTransactionId:"pi_fixture",amount:0})).rejects.toThrow();expect(mocks.refund).not.toHaveBeenCalled();
    await provider.refund({providerTransactionId:"pi_fixture",amount:200});
    expect(mocks.refund).toHaveBeenLastCalledWith({payment_intent:"pi_fixture",reason:"requested_by_customer",amount:200});
    await provider.refund({providerTransactionId:"pi_fixture"});expect(mocks.refund).toHaveBeenLastCalledWith({payment_intent:"pi_fixture",reason:"requested_by_customer"});
  });
  it("maps signed refund amount and does not classify invalid successful checkout",async()=>{
    const provider=new StripePaymentProvider("fixture-key","fixture-secret");
    mocks.construct.mockReturnValueOnce({id:"evt_refund",type:"charge.refunded",data:{object:{metadata:{orderId:"order-1"},amount_refunded:200,currency:"usd"}}});
    expect(await provider.verifyWebhook("fixture","signature")).toMatchObject({type:"payment.refunded",amount:200,currency:"USD",orderId:"order-1"});
    mocks.construct.mockReturnValueOnce({id:"evt_bad",type:"checkout.session.completed",data:{object:{metadata:{},payment_status:"paid",amount_total:500,currency:"usd"}}});
    expect(await provider.verifyWebhook("fixture","signature")).toMatchObject({type:"unknown"});
  });
});
