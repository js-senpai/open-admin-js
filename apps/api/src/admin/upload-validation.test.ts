import { describe, expect, it } from "vitest";
import { validateUpload } from "./upload-validation";

const valid = { filename: "notes.txt", mimeType: "text/plain", contentBase64: "aGk=" };
describe("upload validation", () => {
  it("accepts canonical base64 and exact size", () => {
    const file = validateUpload(valid);
    expect(file.bytes.toString()).toBe("hi");
    expect(file.bytes.length).toBe(2);
    expect(file.filename).toBe("notes.txt");
  });
  it.each([
    { filename: "../notes.txt" }, { filename: "sub\\notes.txt" },
    { filename: "notes\r\n.txt" }, { filename: "\ud800.txt" },
    { filename: "notes.pdf" }, { filename: "notes" },
    { mimeType: "text/html" }, { mimeType: "image/png", filename: "x.png" },
    { contentBase64: "aGl=" }, { contentBase64: "aGk" },
    { contentBase64: "aGk=\n" }, { contentBase64: "" },
    { contentBase64: "AA==" }, { contentBase64: "/w==" }
  ])("rejects invalid upload %#", (patch) => {
    expect(() => validateUpload({ ...valid, ...patch })).toThrow();
  });
  it("bounds decoded size before accepting bytes", () => {
    expect(validateUpload({ ...valid, contentBase64: Buffer.alloc(10 * 1024 * 1024, 65).toString("base64") }).bytes.length).toBe(10 * 1024 * 1024);
    expect(() => validateUpload({ ...valid, contentBase64: Buffer.alloc(10 * 1024 * 1024 + 1, 65).toString("base64") })).toThrow();
  });
  it("accepts matching case-insensitive extension and PDF signature", () => {
    expect(validateUpload({filename:"report.PDF",mimeType:"application/pdf",contentBase64:Buffer.from("%PDF-1.7").toString("base64")}).mimeType).toBe("application/pdf");
  });
});
