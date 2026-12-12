import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import type { SentInfo } from "@openadminjs/mail";

type MailDb = Pick<Prisma.TransactionClient, "jobLog">;
export type MailOperation = "welcome" | "password-reset" | "email-verification" | "order-confirmation" | "order-refunded";
const kinds = new Set<MailOperation>(["welcome", "password-reset", "email-verification", "order-confirmation", "order-refunded"]);
const SENDING = "mail.sending";

export function mailDeliveryId(kind: MailOperation, key: string): string {
  if (!kinds.has(kind) || typeof key !== "string" || !key.trim() || key.length > 256) throw new Error("Invalid mail operation");
  return "mail-" + createHash("sha256").update(JSON.stringify(["openadmin-mail-v1", kind, key])).digest("hex");
}

/**
 * Durable submission claim, not a retrying outbox. SMTP may accept a message
 * before a response is lost. Never retry a previously claimed logical operation.
 */
export async function deliverMailOnce(db: MailDb, kind: MailOperation, key: string, simulated: boolean, send: () => Promise<SentInfo>): Promise<SentInfo> {
  const id = mailDeliveryId(kind, key);
  const name = "mail." + kind;
  try {
    await db.jobLog.create({ data: { id, name, status: SENDING } });
  } catch (failure) {
    if (failure && typeof failure === "object" && "code" in failure && failure.code === "P2002") {
      throw new Error("Mail operation already claimed");
    }
    throw new Error("Mail submission unavailable");
  }

  let result: SentInfo;
  try {
    result = await send();
    if (!result || typeof result.messageId !== "string" || !result.messageId || !Array.isArray(result.accepted) || !result.accepted.length) {
      throw new Error("Mail acceptance unknown");
    }
  } catch {
    // Best effort evidence. If the update fails, sending still blocks retries.
    try {
      await db.jobLog.updateMany({ where: { id, name, status: SENDING }, data: { status: "mail.uncertain" } });
    } catch { /* Keep the original claim; never expose provider or DB details. */ }
    throw new Error("Mail delivery requires reconciliation");
  }

  try {
    const changed = await db.jobLog.updateMany({
      where: { id, name, status: SENDING },
      data: { status: simulated ? "mail.simulated" : "mail.accepted" }
    });
    if (changed.count !== 1) throw new Error("Mail claim changed");
  } catch {
    throw new Error("Mail delivery requires reconciliation");
  }
  return result;
}
