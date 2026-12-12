import { describe, expect, it } from "vitest";
import { dispatchJobId, eventLogId, maintenancePayload, withQueueDeadline, MAINTENANCE_OPTIONS } from "./queue-policy";

const key = "123e4567-e89b-42d3-a456-426614174000";
describe("queue policy", () => {
  it("scopes request IDs by user and rejects malformed keys", () => {
    expect(dispatchJobId("u1", key)).toBe(dispatchJobId("u1", key.toUpperCase()));
    expect(dispatchJobId("u1", key)).not.toBe(dispatchJobId("u2", key));
    expect(dispatchJobId("u1", key)).toMatch(/^maintenance-[a-f0-9]{64}$/);
    expect(dispatchJobId("u1")).not.toBe(dispatchJobId("u1"));
    for (const value of ["", "a:b", key+"\n", [key], null]) expect(() => dispatchJobId("u1",value)).toThrow();
  });
  it("uses stable event IDs and bounded retry retention", () => {
    expect(eventLogId("1","completed")).toBe(eventLogId("1","completed"));
    expect(eventLogId("1","completed")).not.toBe(eventLogId("1","queued"));
    expect(MAINTENANCE_OPTIONS.attempts).toBe(3);
    expect(MAINTENANCE_OPTIONS.backoff).toEqual({type:"exponential",delay:1000});
    expect(MAINTENANCE_OPTIONS.removeOnFail.count).toBeGreaterThan(0);
  });
  it("projects known payload fields and rejects malformed jobs", () => {
    const at = "2026-01-01T00:00:00.000Z";
    expect(maintenancePayload({initiatedBy:"u1",at,secret:"not logged"})).toEqual({initiatedBy:"u1",at});
    for (const data of [null, {}, {initiatedBy:"u1",at:"bad"}, {initiatedBy:"",at}, {initiatedBy:"x".repeat(257),at}]) expect(() => maintenancePayload(data)).toThrow();
  });
  it("bounds pending operations and preserves resolved or rejected results", async () => {
    await expect(withQueueDeadline(Promise.resolve(1),50)).resolves.toBe(1);
    await expect(withQueueDeadline(Promise.reject(new Error("fixture")),50)).rejects.toThrow("fixture");
    await expect(withQueueDeadline(new Promise(()=>{}),10)).rejects.toThrow("deadline");
  });
});
