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

describe("mail security boundaries",()=>{
  it("keeps raw text rendering compatible and ignores inherited and prototype keys",()=>{
    const data=Object.create({inherited:"not public"}) as Record<string,unknown>;
    data.user=Object.assign(Object.create({hidden:"private"}),{name:"A & B"});
    expect(renderTemplate("{{user.name}} {{inherited}} {{user.hidden}} {{user.__proto__.hidden}}",data)).toBe("A & B   ");
  });
  it("escapes built-in HTML in both mock and SMTP, including URL attribute values",async()=>{
    const data={name:'<img src=x onerror="fixture">',appName:"A & B",loginUrl:"https://example.test/login?a=1&b=2"};
    const message={to:"a@example.test",subject:'<Welcome & "hello">',template:"welcome",data};
    const mock=new MockMailDriver();await mock.send(message);
    const html=mock.last()?.html;
    expect(html).toContain("&lt;img src=x onerror=&quot;fixture&quot;&gt;");
    expect(html).toContain("A &amp; B");expect(html).toContain("&lt;Welcome &amp; &quot;hello&quot;&gt;");
    expect(html).toContain('href="https://example.test/login?a=1&amp;b=2"');
    expect(html).not.toContain("<img src=x");
    await new SmtpMailDriver({host:"smtp.example.test",port:587}).send(message);
    expect(transport.sendMail).toHaveBeenCalledWith(expect.objectContaining({html}));
  });
  it("rejects unsafe or missing built-in link values before recording or sending",async()=>{
    const mock=new MockMailDriver(),smtp=new SmtpMailDriver({host:"smtp.example.test",port:587});
    for(const resetUrl of ["javascript:alert(1)","data:text/html,fixture","//example.test/reset","https://user:pass@example.test/reset","https://example.test/\nreset","http://example.test/reset",undefined]) {
      const message={to:"a@example.test",subject:"Reset",template:"password-reset",data:{resetUrl}};
      await expect(mock.send(message)).rejects.toThrow(/URL/i);
      await expect(smtp.send(message)).rejects.toThrow(/URL/i);
    }
    expect(mock.sent).toHaveLength(0);expect(transport.sendMail).not.toHaveBeenCalled();
    await mock.send({to:"a@example.test",subject:"Reset",template:"password-reset",data:{resetUrl:"http://localhost:3000/reset?token=fixture"}});
    expect(mock.last()?.html).toContain("http://localhost:3000/reset?token=fixture");
  });
  it("does not interpret prototype template names as built-ins",async()=>{
    const driver=new MockMailDriver();await driver.send({to:"a@example.test",subject:"Plain",template:"constructor",html:"trusted custom body"});
    expect(driver.last()?.html).toBe("trusted custom body");
  });
  it("passes structured recipient and reply-to addresses and attachments intact",async()=>{
    const driver=new SmtpMailDriver({host:"smtp.example.test",port:587});
    const to=["a@example.test",{name:"Doe, Jane",address:"jane@example.test"}],replyTo={name:"Support",address:"support@example.test"};
    const attachments=[{filename:"fixture.txt",content:Buffer.from("fixture")}];
    await driver.send({to,replyTo,subject:"Plain",text:"body",attachments});
    expect(transport.sendMail).toHaveBeenCalledWith(expect.objectContaining({to,replyTo,attachments,disableFileAccess:true,disableUrlAccess:true}));
  });
  it("initializes one lazy transport across concurrent sends",async()=>{
    const driver=new SmtpMailDriver({host:"smtp.example.test",port:587});
    await Promise.all(Array.from({length:5},()=>driver.send({to:"a@example.test",subject:"Plain"})));
    expect(transport.createTransport).toHaveBeenCalledTimes(1);expect(transport.sendMail).toHaveBeenCalledTimes(5);
  });
  it("retries transport initialization after a failure",async()=>{
    const driver=new SmtpMailDriver({host:"smtp.example.test",port:587});
    transport.createTransport.mockImplementationOnce(()=>{throw Error("fixture init failure");});
    await expect(driver.send({to:"a@example.test",subject:"Plain"})).rejects.toThrow("fixture init failure");
    await expect(driver.send({to:"a@example.test",subject:"Plain"})).resolves.toMatchObject({messageId:"fixture-id"});
    expect(transport.createTransport).toHaveBeenCalledTimes(2);
  });
  it("rejects header controls and attachment path/URL objects before SMTP",async()=>{
    const driver=new SmtpMailDriver({host:"smtp.example.test",port:587});
    const message={to:"a@example.test",subject:"Plain"};
    for(const patch of [{subject:"Hi\r\nBcc: x@example.test"},{to:{name:"Hi\nBcc",address:"a@example.test"}},{replyTo:"a@example.test\r\nBcc: x@example.test"},{attachments:[{filename:"fixture.txt",content:"fixture",path:"/tmp/fixture"}]},{attachments:[{filename:"fixture.txt",content:"fixture",href:"https://example.test/file"}]}])await expect(driver.send({...message,...patch})).rejects.toThrow();
    expect(transport.sendMail).not.toHaveBeenCalled();
  });
});
