import { BadRequestException } from "@nestjs/common";
import { defaultFileValidation } from "@openadminjs/storage";
import { extname } from "node:path";

const extensions: Record<string, string[]> = {
  "image/png": [".png"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/webp": [".webp"],
  "application/pdf": [".pdf"],
  "text/plain": [".txt"]
};
const signatures: Record<string, (bytes: Buffer) => boolean> = {
  "image/png": b => b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
  "image/jpeg": b => b[0] === 255 && b[1] === 216 && b[2] === 255,
  "image/webp": b => b.length >= 12 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP",
  "application/pdf": b => b.toString("latin1", 0, 5) === "%PDF-",
  "text/plain": b => {
    if (b.includes(0)) return false;
    try { new TextDecoder("utf-8", { fatal: true }).decode(b); return true; }
    catch { return false; }
  }
};

export function validateUpload(input: { filename: unknown; mimeType: unknown; contentBase64: unknown }) {
  const { filename, mimeType, contentBase64 } = input;
  if (typeof filename !== "string" || !filename.trim() || filename !== filename.trim() ||
      filename.length > 260 || /[\\/\x00-\x1f\x7f]/.test(filename)) {
    throw new BadRequestException("Invalid upload filename");
  }
  try { encodeURIComponent(filename); } catch { throw new BadRequestException("Invalid upload filename"); }
  if (typeof mimeType !== "string") throw new BadRequestException("Invalid MIME type");
  const mime = mimeType.trim().toLowerCase();
  const extension = extname(filename).toLowerCase();
  if (!defaultFileValidation.mimeTypes.includes(mime) ||
      !defaultFileValidation.extensions.includes(extension) ||
      !extensions[mime]?.includes(extension)) {
    throw new BadRequestException("File extension does not match an allowed MIME type");
  }
  const limit = defaultFileValidation.maxSizeBytes;
  if (typeof contentBase64 !== "string" || !contentBase64 ||
      contentBase64.length > Math.ceil(limit / 3) * 4 ||
      contentBase64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(contentBase64)) {
    throw new BadRequestException("Invalid or oversized base64");
  }
  const padding = contentBase64.endsWith("==") ? 2 : contentBase64.endsWith("=") ? 1 : 0;
  const size = contentBase64.length / 4 * 3 - padding;
  if (size < 1 || size > limit) throw new BadRequestException("File is too large or empty");
  const bytes = Buffer.from(contentBase64, "base64");
  if (bytes.length !== size || bytes.toString("base64") !== contentBase64) {
    throw new BadRequestException("Invalid base64 encoding");
  }
  if (!signatures[mime]?.(bytes)) throw new BadRequestException("File content does not match MIME type");
  return { filename, mimeType: mime, contentBase64, bytes };
}
