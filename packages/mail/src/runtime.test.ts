import { describe, expect, it, vi, beforeEach } from "vitest";
import { createMailDriver, MockMailDriver, SmtpMailDriver, renderTemplate, EMAIL_TEMPLATES } from "./index.js";
const transport=vi.hoisted(()=>({sendMail:vi.fn(),createTransport:vi.fn()}));
vi.mock("nodemailer",()=>({createTransport:transport.createTransport}));
beforeEach(()=>{vi.clearAllMocks();transport.createTransport.mockReturnValue({sendMail:transport.sendMail});transport.sendMail.mockResolvedValue({messageId:"fixture-id",accepted:["a@example.test"]});});
describe("mail runtime",()=>{
  it("renders nested values, zero, false and missing values",()=>{
    expect(renderTemplate("{{user.name}} {{count}} {{enabled}} {{missing}}",{user:{name:"Ada"},count:0,enabled:false})).toBe("Ada 0 false ");
  });
  it("renders built-in templates and records mock delivery without mutating input",async()=>{
    const driver=new MockMailDriver();
    const message={to:["a@example.test","b@example.test"],subject:"Welcome",template:"welcome",data:{name:"Ada",appName:"Example",loginUrl:"https://example.test/login"}};
    const result=await driver.send(message);
    expect(result.accepted).toEqual(message.to);expect(driver.last()?.html).toContain("Ada");expect(driver.last()?.html).toContain("https://example.test/login");expect(driver.last()?.sentAt).toBeInstanceOf(Date);
    expect(message).not.toHaveProperty("html");expect(driver.sent).toHaveLength(1);driver.clear();expect(driver.last()).toBeUndefined();
    expect(Object.keys(EMAIL_TEMPLATES)).toContain("password-reset");
  });
  it("passes through unknown templates and uses factory defaults",async()=>{
    const driver=createMailDriver();expect(driver).toBeInstanceOf(MockMailDriver);
    await driver.send({to:"a@example.test",subject:"Subject",template:"custom",html:"custom body"});
    expect((driver as MockMailDriver).last()?.html).toBe("custom body");
    expect(createMailDriver({host:"smtp.example.test",port:465})).toBeInstanceOf(SmtpMailDriver);
  });
  it("lazily creates SMTP transport, reuses it and forwards resolved message",async()=>{
    const driver=new SmtpMailDriver({host:"smtp.example.test",port:465,from:"sender@example.test",appName:"Example"});
    expect(transport.createTransport).not.toHaveBeenCalled();
    const msg={to:"a@example.test",subject:"Reset",template:"password-reset",data:{name:"Ada",resetUrl:"https://example.test/reset",expiresIn:"10 min"}};
    expect(await driver.send(msg)).toEqual({messageId:"fixture-id",accepted:["a@example.test"]});
    expect(transport.createTransport).toHaveBeenCalledWith(expect.objectContaining({host:"smtp.example.test",port:465,secure:true}));
    expect(transport.sendMail).toHaveBeenCalledWith(expect.objectContaining({from:"sender@example.test",to:"a@example.test",html:expect.stringContaining("https://example.test/reset")}));
    await driver.send({to:"a@example.test",subject:"Plain",text:"body"});expect(transport.createTransport).toHaveBeenCalledTimes(1);
    transport.sendMail.mockRejectedValueOnce(new Error("fixture unavailable"));await expect(driver.send(msg)).rejects.toThrow("fixture unavailable");
  });
});
