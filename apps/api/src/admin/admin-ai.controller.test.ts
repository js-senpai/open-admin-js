import { describe, expect, it, vi } from "vitest";
import { AdminAiController } from "./admin-ai.controller";
import { SafeAiService } from "./safe-ai.service";

describe("read-only assistant controller", () => {
  const user = { permissions: ["ai.chat"] };
  it("rejects unauthorized callers before invoking the service", () => {
    const ai = new SafeAiService();
    const chat = vi.spyOn(ai,"chat");
    expect(() => new AdminAiController(ai).chat({permissions:[]},{message:"hello"})).toThrow("Missing permission");
    expect(chat).not.toHaveBeenCalled();
  });
  it("rejects legacy action, attachments, context and inherited message", () => {
    const ai = new SafeAiService();
    const chat = vi.spyOn(ai,"chat");
    const controller = new AdminAiController(ai);
    for (const payload of [{message:"x",confirmAction:true},{message:"x",attachments:[]},{message:"x",pagePath:"/"},{message:"x",tools:[]},Object.create({message:"x"}),{}])
      expect(() => controller.chat(user,payload)).toThrow("Only a message is accepted");
    expect(chat).not.toHaveBeenCalled();
  });
  it("does not allow operator configuration through HTTP even for wildcard permission", () => {
    expect(() => new AdminAiController(new SafeAiService()).updateConfig({permissions:["*"]})).toThrow("managed by the deployment operator");
  });
});
