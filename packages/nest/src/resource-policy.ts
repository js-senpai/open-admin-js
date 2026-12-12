import { BadRequestException, ForbiddenException } from "@nestjs/common";
import { isSensitiveField, shouldApplyListScope, listScopeWhereClause } from "@openadminjs/core";
import type { ResourceConfig, ResourceField } from "@openadminjs/core";
export type UserContext = { id: string; email?: string; permissions: string[] };
export function isOutOfListScope(resource: ResourceConfig, user: UserContext, record: unknown): boolean {
    if (resource.name === "settings" && String((record as Record<string, unknown>).key ?? "").toLowerCase().startsWith("ai.")) return true;
    if (!shouldApplyListScope(resource, user.permissions)) return false;
    const clause = listScopeWhereClause(resource, user.id);
    if (!clause) return false;
    const row = record as Record<string, unknown>;
    for (const [key, expected] of Object.entries(clause)) {
      if (row[key] !== expected) return true;
    }
    return false;
  }

export function has(user: UserContext, permission?: string) {
    return Boolean(permission && (user.permissions.includes(permission) || user.permissions.includes("*")));
  }

export function systemScope(resource: ResourceConfig) {
    // Prisma's case-sensitivity differs by provider. Explicit ASCII variants keep
    // the same reserved prefix predicate in list/count and mutation queries.
    return resource.name === "settings"
      ? { NOT: { OR: ["ai.", "aI.", "Ai.", "AI."].map(prefix => ({ key: { startsWith: prefix } })) } }
      : undefined;
  }

export function canReadField(resource: ResourceConfig, name: string, user: UserContext) {
    const field = Object.hasOwn(resource.fields, name) ? resource.fields[name] : undefined;
    return Boolean(field && !isSensitiveField(name, field) && (!field.permissions?.read || has(user, field.permissions.read)));
  }

export function safeData(resource: ResourceConfig, data: Record<string, unknown>, mode: "create" | "edit", user: UserContext) {
    for (const name of Object.keys(data)) {
      const field = Object.hasOwn(resource.fields, name) ? resource.fields[name] : undefined;
      if (!field) throw new BadRequestException({ message: "Unknown field", code: "FIELD_UNKNOWN" });
      const permission = field.permissions?.[mode === "create" ? "create" : "update"];
      if (permission && !has(user, permission)) throw new ForbiddenException({ message: "Missing field permission", code: "FIELD_PERMISSION_DENIED" });
      if (field[mode] === false || isSensitiveField(name, field) || field.type === "id" || field.type === "computed") throw new ForbiddenException("Field is not writable");
    }
    if (resource.name === "settings" && "key" in data && String(data.key).toLowerCase().startsWith("ai.")) throw new ForbiddenException("Reserved setting");
    return { ...data };
  }

export function redact(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(item => redact(item));
    if (!value || typeof value !== "object" || value instanceof Date) return value;
    return Object.fromEntries(Object.entries(value).filter(([name]) => !isSensitiveField(name)).map(([name, item]) => [name, redact(item)]));
  }

export function auditSnapshot(resource: ResourceConfig, record: unknown) {
    if (!record || typeof record !== "object") return {};
    return redact(Object.fromEntries(Object.entries(record).filter(([name]) => {
      const field = resource.fields[name];
      return Object.hasOwn(resource.fields, name) && field && !isSensitiveField(name, field) && field.type !== "json";
    })));
  }

const scalar = (value: unknown): value is string | number | boolean | null =>
    value === null || typeof value === "string" || typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value));

function projectJson(value: unknown, seen = new WeakSet<object>(), depth = 0): unknown {
    if (scalar(value)) return value;
    if (!value || typeof value !== "object" || depth >= 32 || seen.has(value)) return null;
    if (!Array.isArray(value) && ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return null;
    seen.add(value);
    try {
      if (Array.isArray(value)) return value.map(item => projectJson(item, seen, depth + 1));
      return Object.fromEntries(Object.entries(value)
        .filter(([name]) => !isSensitiveField(name) && !["__proto__", "constructor", "prototype"].includes(name))
        .map(([name, item]) => [name, projectJson(item, seen, depth + 1)]));
    } finally { seen.delete(value); }
}

function projectField(field: ResourceField, value: unknown): unknown {
    if (field.type === "json") return projectJson(value);
    if (scalar(value)) return value;
    if (field.type === "multiselect" && Array.isArray(value) && value.every(scalar)) return value.slice();
    if (["date", "datetime"].includes(field.type) && value instanceof Date && Number.isFinite(value.getTime())) return value;
    // Prisma Decimal serializes to a string. Never return the arbitrary object
    // or its properties, and accept only a finite-looking decimal representation.
    if (["decimal", "money", "number"].includes(field.type) && value && typeof value === "object" &&
        typeof (value as {toJSON?:unknown}).toJSON === "function") {
      try {
        const serialized = (value as {toJSON:()=>unknown}).toJSON();
        if (typeof serialized === "string" && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(serialized)) return serialized;
      } catch { /* unsupported serialization: omit */ }
    }
    // Generic records have no target-resource context to authorize expanded relations.
    return undefined;
}

export function sanitizeRecord(resource: ResourceConfig, record: unknown, user: UserContext) {
    if (!record || typeof record !== "object") return record;
    if (resource.name === "settings" && String((record as Record<string, unknown>).key ?? "").toLowerCase().startsWith("ai.")) return {};
    const entries: [string, unknown][] = [];
    for (const [name, value] of Object.entries(record)) {
      if (!canReadField(resource, name, user)) continue;
      // Historical snapshots cannot reliably be sanitized retroactively.
      if (resource.name === "audit-logs" && (name === "before" || name === "after")) continue;
      const projected = projectField(resource.fields[name]!, value);
      if (projected !== undefined) entries.push([name, projected]);
    }
    return Object.fromEntries(entries);
  }

