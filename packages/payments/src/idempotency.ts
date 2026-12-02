import { createHash } from "node:crypto";

export type PaymentOperation = "checkout" | "refund";

/** Namespaced opaque caller key; never derived from mutable request parameters. */
export function providerOperationKey(operation: PaymentOperation, key: unknown): string | undefined {
  if (key === undefined) return undefined;
  if (typeof key !== "string" || !/^[a-zA-Z0-9_-]{16,128}$/.test(key)) throw new Error("Invalid idempotency key");
  return "openadminjs-v1-" + operation + "-" + key;
}

/** Fingerprint only the effective request; object key ordering is immaterial. */
export function requestFingerprint(value: unknown): string {
  const serialized = JSON.stringify(value, (_key, item: unknown) => {
    if (item && typeof item === "object" && !Array.isArray(item)) {
      return Object.fromEntries(Object.entries(item).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
    }
    return item;
  });
  if (serialized === undefined) throw new Error("Invalid idempotent request");
  return createHash("sha256").update(serialized).digest("hex");
}

/** Development-only, synchronous bounded replay cache for flat result records. */
export class MockReplayCache<T extends object> {
  private readonly entries = new Map<string, { fingerprint: string; result: T }>();
  private readonly capacity: number;

  constructor(capacity = 1000) {
    this.capacity = capacity;
  }

  run(key: string | undefined, fingerprint: string, create: () => T): T {
    if (key === undefined) return create();
    const existing = this.entries.get(key);
    if (existing) {
      if (existing.fingerprint !== fingerprint) throw new Error("Idempotency key conflict");
      return { ...existing.result };
    }
    if (this.entries.size >= this.capacity) throw new Error("Mock idempotency capacity reached");
    const result = create();
    this.entries.set(key, { fingerprint, result: { ...result } });
    return { ...result };
  }
}
