import { describe, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { appendBusinessIntent, type BusinessIntent } from "./business-outbox";
import { referenceDigest } from "./retention";

const base = { topic: "example.sync.v1", key: "operation-12345678", reference: "record_123" };
function fixture() {
  const rows = new Map<string, { id: string; topic: string; reference: string; status: string; archivedAt: Date | null; referenceDigest: string | null }>();
  const upsert = vi.fn(async ({ where, create, update }: { where: { id: string }; create: { id: string; topic: string; reference: string }; update: object }) => {
    expect(update).toEqual({});
    if (!rows.has(where.id)) rows.set(where.id, { ...create, status: "pending", archivedAt: null, referenceDigest: null });
    return rows.get(where.id);
  });
  return { rows, upsert, tx: { outboxEvent: { upsert } } as unknown as Pick<Prisma.TransactionClient, "outboxEvent"> };
}
describe("private business outbox producer", () => {
  it("reuses the stable topic-scoped identity", async () => {
    const f = fixture();
    const id = await appendBusinessIntent(f.tx, base);
    expect(await appendBusinessIntent(f.tx, base)).toBe(id);
    expect(await appendBusinessIntent(f.tx, { ...base, topic: "example.other.v1" })).not.toBe(id);
    expect(f.rows.size).toBe(2);
  });
  it("rejects a conflicting immutable reference", async () => {
    const f = fixture();
    await appendBusinessIntent(f.tx, base);
    await expect(appendBusinessIntent(f.tx, { ...base, reference: "other" })).rejects.toThrow("conflict");
    expect(f.rows.size).toBe(1);
  });
  it("rejects malformed and extra fields before database access", async () => {
    const f = fixture();
    for (const input of [{ ...base, topic: "a/../b" }, { ...base, key: "short" }, { ...base, reference: "https://example.test" }, { ...base, payload: "secret" }, { ...base, key: 123 }, null]) {
      await expect(appendBusinessIntent(f.tx, input as BusinessIntent)).rejects.toThrow("Invalid");
    }
    expect(f.upsert).not.toHaveBeenCalled();
  });
  it("replays archived terminal identity and rejects a different reference", async () => {
    const f = fixture();
    const id = await appendBusinessIntent(f.tx, base);
    const row = f.rows.get(id)!;
    Object.assign(row, { status: "completed", archivedAt: new Date(), reference: "", referenceDigest: referenceDigest(id, base.reference) });
    expect(await appendBusinessIntent(f.tx, base)).toBe(id);
    await expect(appendBusinessIntent(f.tx, { ...base, reference: "other" })).rejects.toThrow("conflict");
    expect(row.status).toBe("completed");
    expect(row.reference).toBe("");
  });
  it("rejects a root client before any write", async () => {
    const f = fixture();
    await expect(appendBusinessIntent({ ...f.tx, $transaction() {} } as typeof f.tx, base)).rejects.toThrow("transaction client");
    expect(f.upsert).not.toHaveBeenCalled();
  });
  it("propagates database errors", async () => {
    const f = fixture();
    f.upsert.mockRejectedValueOnce(Error("db failure"));
    await expect(appendBusinessIntent(f.tx, base)).rejects.toThrow("db failure");
  });
});
