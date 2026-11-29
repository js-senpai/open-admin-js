import { BadRequestException, ForbiddenException, HttpException, Inject, Injectable, NotFoundException, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { LocalStorage } from "@openadminjs/storage";
import { validateUpload } from "./upload-validation";
import type { ResourceConfig } from "@openadminjs/core";
import {
  listScopeWhereClause,
  mergeWhereClauses,
  resolveResourceForLocale,
  shouldApplyListScope
} from "@openadminjs/core";
import { randomBytes, createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { resolve } from "node:path";
import { cleanupScope, createStorageCleanupIntent, processStorageCleanup } from "./storage-cleanup";
import { PrismaService } from "../common/prisma.service";
import { pluginRuntime } from "../plugins/plugin-runtime";
import { getResource, resources } from "../resources/registry";
import {
  runAfterCreate,
  runAfterDelete,
  runAfterUpdate,
  runBeforeCreate,
  runBeforeDelete,
  runBeforeUpdate
} from "../resources/resource-hooks.runner";
import { parseWritePayload } from "./validate-resource-payload";
import { allowedPersonalTokenScopes } from "../common/permission-policy";

import { isOutOfListScope, has, systemScope, canReadField, safeData, auditSnapshot, sanitizeRecord, type UserContext } from "./resource-policy";
import { buildWhere, buildOrderBy, normalizeResourceSearch, searchableResourceFields, parsePaginationInteger, RESOURCE_QUERY_LIMITS } from "./resource-query";
type PrismaDelegate = {
  findMany(args?: unknown): Promise<unknown[]>;
  count(args?: unknown): Promise<number>;
  findUnique(args: unknown): Promise<unknown | null>;
  create(args: unknown): Promise<unknown>;
  update(args: unknown): Promise<unknown>;
  delete(args: unknown): Promise<unknown>;
};

@Injectable()
export class AdminResourceService implements OnModuleInit, OnModuleDestroy {
  private readonly storageRoot = resolve(process.env.UPLOADS_ROOT || "uploads");
  private readonly storageVolume = process.env.OPENADMIN_STORAGE_VOLUME_ID;
  private readonly storageScope = cleanupScope(this.storageRoot, this.storageVolume);
  private readonly storage = new LocalStorage(this.storageRoot);
  private cleanupTimer?: ReturnType<typeof setInterval>;
  private cleanupBatch?: Promise<void>;
  private stopping = false;

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  onModuleInit() {
    if (this.storageVolume === undefined || this.cleanupTimer || this.stopping) return;
    this.cleanupTimer = setInterval(() => { void this.reconcileStorageCleanup(); }, 15000);
    this.cleanupTimer.unref();
  }

  async onModuleDestroy() {
    this.stopping = true;
    if (this.cleanupTimer) clearInterval(this.cleanupTimer);
    await this.cleanupBatch;
  }

  reconcileStorageCleanup(): Promise<void> {
    if (this.storageVolume === undefined || this.stopping) return Promise.resolve();
    if (this.cleanupBatch) return this.cleanupBatch;
    this.cleanupBatch = this.runStorageCleanupBatch().catch(() => {
      console.warn("Storage cleanup reconciliation unavailable");
    }).finally(() => { this.cleanupBatch = undefined; });
    return this.cleanupBatch;
  }

  private async runStorageCleanupBatch() {
    const rows = await this.prisma.jobLog.findMany({
      where: { name: this.storageScope, status: "outbox.pending" },
      orderBy: [{ updatedAt: "asc" }, { id: "asc" }], take: 10, select: { id: true }
    });
    for (const row of rows) {
      if (this.stopping) break;
      await this.cleanupFile(row.id);
    }
  }

  private async cleanupFile(intentId: string) {
    try { await processStorageCleanup(this.prisma, this.storageScope, this.storageRoot, this.storage, intentId); }
    catch { console.warn("Storage cleanup remains pending; operator review may be required"); }
  }

  listResources(user: UserContext, locale?: string) {
    return resources
      .filter((resource) => has(user, resource.permissions.read))
      .map((resource) => {
        const view = resolveResourceForLocale(resource, locale);
        return {
          name: view.name,
          label: view.label,
          icon: view.icon,
          titleField: view.titleField,
          permissions: view.permissions,
          fields: Object.fromEntries(Object.entries(view.fields).filter(([name]) => canReadField(resource, name, user)).map(([name, field]) => [name, { ...field, create: field.create !== false && (!field.permissions?.create || has(user, field.permissions.create)), edit: field.edit !== false && (!field.permissions?.update || has(user, field.permissions.update)) }])),
          actions: Object.fromEntries(Object.entries(view.actions ?? {}).filter(([,action])=>has(user,action.permission)).map(([name,{handler,...config}])=>[name,config])),
          i18n: view.i18n,
          seo: view.seo
        };
      });
  }

  async globalSearch(
    query: string,
    user: UserContext,
    opts?: { perResourceLimit?: number; resources?: string[] }
  ): Promise<Array<{ resource: string; resourceLabel: string; id: string; title: string }>> {
    const q = normalizeResourceSearch(query);
    if (q.length < 2) return [];
    const requestedLimit = parsePaginationInteger(opts?.perResourceLimit, 5);
    if (!Number.isSafeInteger(requestedLimit) || requestedLimit < 1) throw new BadRequestException("Invalid search limit");
    const perResourceLimit = Math.min(requestedLimit, 20);
    const whitelist = opts?.resources ? new Set(opts.resources.map((v) => v.toLowerCase())) : null;
    const out: Array<{ resource: string; resourceLabel: string; id: string; title: string }> = [];

    for (const resource of resources) {
      if (whitelist && !whitelist.has(resource.name.toLowerCase())) continue;
      if (!has(user, resource.permissions.read)) continue;
      const searchable = searchableResourceFields(resource,user);
      if (!searchable.length) continue;

      const scope = shouldApplyListScope(resource, user.permissions) ? listScopeWhereClause(resource, user.id) : undefined;
      const where = mergeWhereClauses(
        buildWhere(resource, {search:q}, user),
        mergeWhereClauses(scope, systemScope(resource))
      );
      const rows = await this.delegate(resource).findMany({
        where,
        take: perResourceLimit,
        orderBy: buildOrderBy(resource, "createdAt:desc", user)
      });
      for (const row of rows) {
        const safe = sanitizeRecord(resource, row, user) as Record<string, unknown>;
        const id = String(safe.id ?? "");
        if (!id) continue;
        const tf = resource.titleField ?? "id";
        const title = String(safe[tf] ?? safe.name ?? safe.title ?? id);
        out.push({ resource: resource.name, resourceLabel: String(resource.label), id, title });
      }
    }

    return out.slice(0, 60);
  }

  async list(name: string, query: Record<string, unknown>, user: UserContext) {
    const resource = this.authorizedResource(name, user, "read");
    const delegate = this.delegate(resource);
    const page = parsePaginationInteger(query.page, 1);
    const requestedLimit = parsePaginationInteger(query.limit, 20);
    if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(requestedLimit) || requestedLimit < 1) throw new BadRequestException({ message: "Invalid pagination", code: "PAGINATION_INVALID" });
    const limit = Math.min(requestedLimit, 100);
    if (!Number.isSafeInteger((page - 1) * limit) || (page - 1) * limit > RESOURCE_QUERY_LIMITS.offset) throw new BadRequestException("Invalid pagination offset");
    const baseWhere = buildWhere(resource, query, user);
    const scope = shouldApplyListScope(resource, user.permissions) ? listScopeWhereClause(resource, user.id) : undefined;
    const where = mergeWhereClauses(baseWhere, mergeWhereClauses(scope, systemScope(resource)));
    const orderBy = buildOrderBy(resource, (query.sort === undefined ? "createdAt:desc" : query.sort) as string, user);
    const [data, total] = await Promise.all([
      delegate.findMany({ where, orderBy, skip: (page - 1) * limit, take: limit }),
      delegate.count({ where })
    ]);
    return { data: data.map((row) => sanitizeRecord(resource, row, user)), meta: { page, limit, total, pages: Math.ceil(total / limit) || 1 } };
  }

  async get(name: string, id: string, user: UserContext) {
    const resource = this.authorizedResource(name, user, "read");
    const record = await this.delegate(resource).findUnique({ where: { id } });
    if (!record) throw new NotFoundException({ message: "Record not found", code: "NOT_FOUND" });
    if (isOutOfListScope(resource, user, record)) {
      throw new NotFoundException({ message: "Record not found", code: "NOT_FOUND" });
    }
    return sanitizeRecord(resource, record, user);
  }

  async create(name: string, data: Record<string, unknown>, user: UserContext) {
    if (name === "files") throw new ForbiddenException("Use the dedicated upload endpoint");
    return this.createRecord(name, data, user);
  }

  private async createRecord(name: string, data: Record<string, unknown>, user: UserContext) {
    const resource = this.authorizedResource(name, user, "create");

    if (name === "api-tokens") {
      const label = typeof data.name === "string" ? data.name.trim() : "";
      const scopes = Array.isArray(data.scopes) ? [...new Set(data.scopes)] : [];
      const allowed = new Set(allowedPersonalTokenScopes(resources, user.permissions));
      if (!label || label.length > 120 || !scopes.length || scopes.length > 50 || !scopes.every(s=>typeof s==="string" && allowed.has(s))) throw new BadRequestException("Choose explicit permitted resource read scopes");
      const plainToken = "oajs_" + randomBytes(32).toString("base64url");
      const created = await this.prisma.$transaction(async tx => {
        const record = await tx.apiToken.create({data:{name:label, scopes:scopes as string[], userId:user.id, tokenHash:createHash("sha256").update(plainToken).digest("hex")}});
        await tx.auditLog.create({data:{userId:user.id,resource:name,resourceId:record.id,action:"create"}});
        return record;
      });
      return {...sanitizeRecord(resource,created,user) as object,plainToken};
    }

    const payload = safeData(resource, data, "create", user);
    const hookUser = { id: user.id, email: user.email ?? "", permissions: user.permissions };
    const record = await this.prisma.$transaction(async (tx) => {
      const txDelegate = (tx as unknown as Record<string, PrismaDelegate>)[resource.model];
      if (!txDelegate) throw new NotFoundException({ message: "Prisma model not found", code: "MODEL_NOT_FOUND" });
      await runBeforeCreate(name, resource, hookUser, tx, payload);
      const validated = parseWritePayload(resource, "create", safeData(resource, payload, "create", user));
      if (name === "notifications") validated.userId = user.id;
      if (name === "files" && ["filename", "path", "mimeType", "size"].some(key => validated[key] !== data[key])) {
        throw new BadRequestException("Resource hooks must not change stored file metadata");
      }
      const created = await txDelegate.create({ data: validated });
      await tx.auditLog.create({
        data: { userId: user.id, resource: name, resourceId: (created as { id?: string }).id, action: "create", before: Prisma.JsonNull, after: auditSnapshot(resource, created) as object }
      });
      await runAfterCreate(name, resource, hookUser, tx, payload, created);
      return created;
    });
    return sanitizeRecord(resource, record, user);
  }

  async update(name: string, id: string, data: Record<string, unknown>, user: UserContext) {
    const resource = this.authorizedResource(name, user, "update");
    const payload = safeData(resource, data, "edit", user);
    const hookUser = { id: user.id, email: user.email ?? "", permissions: user.permissions };
    const scope = shouldApplyListScope(resource, user.permissions) ? listScopeWhereClause(resource, user.id) : undefined;
    const record = await this.prisma.$transaction(async (tx) => {
      const txDelegate = (tx as unknown as Record<string, PrismaDelegate>)[resource.model];
      if (!txDelegate) throw new NotFoundException({ message: "Prisma model not found", code: "MODEL_NOT_FOUND" });
      const where = { id, ...(scope ?? {}), ...(systemScope(resource) ?? {}) };
      const before = await txDelegate.findUnique({ where });
      if (!before || isOutOfListScope(resource, user, before)) throw new NotFoundException({ message: "Record not found", code: "NOT_FOUND" });
      await runBeforeUpdate(name, resource, hookUser, tx, id, payload);
      const validated = parseWritePayload(resource, "edit", safeData(resource, payload, "edit", user));
      const jsonFields = Object.keys(validated).filter(field => resource.fields[field]?.type === "json");
      if (jsonFields.length) {
        // A trusted hook can modify the row in the same transaction. Re-read
        // before checking redacted JSON so its changes are not overwritten blindly.
        const current = await txDelegate.findUnique({ where });
        if (!current || isOutOfListScope(resource, user, current)) throw new NotFoundException("Record not found");
        const visible = sanitizeRecord(resource, current, user) as Record<string, unknown>;
        for (const field of jsonFields) {
          if (!Object.hasOwn(visible, field) || !isDeepStrictEqual(visible[field], (current as Record<string, unknown>)[field])) {
            throw new ForbiddenException({ message: "JSON contains hidden values; use an authorized dedicated editor", code: "JSON_REDACTED_WRITE_DENIED" });
          }
        }
      }
      const updated = await txDelegate.update({ where, data: validated });
      await tx.auditLog.create({
        data: { userId: user.id, resource: name, resourceId: id, action: "update", before: auditSnapshot(resource, before) as object, after: auditSnapshot(resource, updated) as object }
      });
      await runAfterUpdate(name, resource, hookUser, tx, id, payload, before, updated);
      return updated;
    }, { isolationLevel: "Serializable" });
    return sanitizeRecord(resource, record, user);
  }

  async delete(name: string, id: string, user: UserContext) {
    const resource = this.authorizedResource(name, user, "delete");
    const hookUser = { id: user.id, email: user.email ?? "", permissions: user.permissions };
    const cleanup = await this.prisma.$transaction(async (tx) => {
      const txDelegate = (tx as unknown as Record<string, PrismaDelegate>)[resource.model];
      if (!txDelegate) throw new NotFoundException({ message: "Prisma model not found", code: "MODEL_NOT_FOUND" });
      const scope = shouldApplyListScope(resource, user.permissions) ? listScopeWhereClause(resource, user.id) : undefined;
      const where = { id, ...(scope ?? {}), ...(systemScope(resource) ?? {}) };
      const current = await txDelegate.findUnique({ where });
      if (!current || isOutOfListScope(resource, user, current)) throw new NotFoundException({ message: "Record not found", code: "NOT_FOUND" });
      await runBeforeDelete(name, resource, hookUser, tx, id);
      await txDelegate.delete({ where });
      await tx.auditLog.create({
        data: { userId: user.id, resource: name, resourceId: id, action: "delete", before: auditSnapshot(resource, current) as object, after: Prisma.JsonNull }
      });
      await runAfterDelete(name, resource, hookUser, tx, id);
      return name === "files"
        ? createStorageCleanupIntent(tx, this.storageScope, id, (current as Record<string,unknown>).path)
        : null;
    }, { isolationLevel: "Serializable" });

    // The intent and metadata deletion are committed together. A failed unlink
    // must not turn a successful metadata deletion into a failed API response.
    if (cleanup) await this.cleanupFile(cleanup.id);
    return { ok: true };
  }

  async action(name: string, id: string, action: string, user: UserContext, input?: unknown) {
    const resource = this.authorizedResource(name,user,"read");
    const config = resource.actions?.[action];
    if (!resource || !config) throw new NotFoundException({ message: "Action not found", code: "ACTION_NOT_FOUND" });
    if (!has(user, config.permission)) throw new ForbiddenException({ message: "Missing permission", code: "PERMISSION_DENIED" });

    if (config.handler) {
      const existing = await this.delegate(resource).findUnique({ where: { id } });
      if (!existing) throw new NotFoundException({ message: "Record not found", code: "NOT_FOUND" });
      if (isOutOfListScope(resource, user, existing)) {
        throw new NotFoundException({ message: "Record not found", code: "NOT_FOUND" });
      }
      const result = await config.handler({
        id,
        prisma: this.prisma,
        user: { id: user.id, email: user.email ?? "", permissions: user.permissions },
        input
      });
      await this.audit(user.id, name, id, action, auditSnapshot(resource, existing), auditSnapshot(resource, result));
      return sanitizeRecord(resource, result, user);
    }

    throw new NotFoundException({ message: "Action not implemented for this resource", code: "ACTION_NOT_IMPLEMENTED" });
  }

  async bulk(
    name: string,
    dto: { action: string; ids: string[]; input?: Record<string, unknown> },
    user: UserContext
  ): Promise<{ ok: number; failures: { id: string; message: string }[] }> {
    const uniqueIds = [...new Set(dto.ids.map(String).filter(Boolean))];
    if (!uniqueIds.length) throw new BadRequestException({ message: "No ids provided", code: "BULK_EMPTY" });

    const failures: { id: string; message: string }[] = [];
    let ok = 0;

    if (uniqueIds.length > 100) throw new BadRequestException("Bulk limit is 100");
    if (dto.action === "delete") {
      this.authorizedResource(name, user, "delete");
      for (const id of uniqueIds) {
        try {
          await this.delete(name, id, user);
          ok += 1;
        } catch (err: unknown) {
          failures.push({ id, message: this.bulkErrorMessage(err) });
        }
      }
      return { ok, failures };
    }

    const resource = getResource(name);
    const config = resource?.actions?.[dto.action];
    if (!resource || !config?.handler) {
      throw new NotFoundException({ message: "Action not found", code: "ACTION_NOT_FOUND" });
    }
    if (!has(user, config.permission)) throw new ForbiddenException({ message: "Missing permission", code: "PERMISSION_DENIED" });

    for (const id of uniqueIds) {
      try {
        await this.action(name, id, dto.action, user, dto.input);
        ok += 1;
      } catch (err: unknown) {
        failures.push({ id, message: this.bulkErrorMessage(err) });
      }
    }
    return { ok, failures };
  }

  async reorder(name: string, orderedIds: string[], user: UserContext, baseIndex = 0): Promise<{ ok: true }> {
    const resource = this.authorizedResource(name, user, "update");
    const orderField = resource.fields.order;
    if (!orderField || orderField.type !== "number" || orderField.edit === false || (orderField.permissions?.update && !has(user,orderField.permissions.update))) {
      throw new BadRequestException({ message: "Resource does not support drag-and-drop ordering", code: "REORDER_UNSUPPORTED" });
    }
    const uniqueIds = [...new Set(orderedIds.map(String).filter(Boolean))];
    if (!uniqueIds.length || uniqueIds.length > 100 || !Number.isSafeInteger(baseIndex) || baseIndex < 0 || baseIndex + uniqueIds.length > 2147483647) throw new BadRequestException({ message: "Invalid reorder request", code: "REORDER_INVALID" });

    const delegate = this.delegate(resource);
    const rows = await delegate.findMany({ where: { id: { in: uniqueIds } } });
    if (rows.length !== uniqueIds.length) {
      throw new BadRequestException({ message: "One or more records were not found", code: "REORDER_IDS_INVALID" });
    }
    for (const row of rows) {
      if (isOutOfListScope(resource, user, row)) {
        throw new ForbiddenException({ message: "Missing permission", code: "PERMISSION_DENIED" });
      }
    }

    await this.prisma.$transaction(async (tx) => {
      const txDelegate = (tx as unknown as Record<string, PrismaDelegate>)[resource.model];
      if (!txDelegate) throw new NotFoundException({ message: "Prisma model not found", code: "MODEL_NOT_FOUND" });
      for (let i = 0; i < uniqueIds.length; i++) {
        await txDelegate.update({
          where: { id: uniqueIds[i], ...(shouldApplyListScope(resource,user.permissions)?listScopeWhereClause(resource,user.id):{}) },
          data: { order: baseIndex + i }
        });
      }
      await tx.auditLog.create({
      data: {
        userId: user.id,
        resource: name,
        resourceId: uniqueIds[0],
        action: "reorder",
        before: { ids: uniqueIds, previous: rows.map((r) => ({ id: (r as { id: string }).id, order: (r as { order?: number }).order })) } as object,
        after: { ids: uniqueIds, baseIndex, order: uniqueIds.map((id, index) => ({ id, order: baseIndex + index })) } as object
      }
    });
    });

    return { ok: true };
  }

  async uploadFile(
    input: { filename: string; mimeType: string; contentBase64: string; targetPath?: string },
    user: UserContext
  ): Promise<Record<string, unknown>> {
    this.authorizedResource("files", user, "create");
    if (input.targetPath !== undefined) throw new BadRequestException({ message: "Custom upload paths are not allowed", code: "UPLOAD_PATH_INVALID" });
    let current = validateUpload(input);
    const mediaHooks = pluginRuntime.getMediaHooks();
    const hookUser = { ...user, email: user.email ?? "" };
    for (const mediaHook of mediaHooks) {
      const { filename, mimeType, contentBase64, bytes } = current;
      await mediaHook.beforeStore?.({ filename, mimeType, size: bytes.length, contentBase64, user: hookUser });
      const transformed = await mediaHook.transform?.({ filename, mimeType, contentBase64, user: hookUser });
      if (transformed !== undefined) {
        if (!transformed || typeof transformed !== "object") throw new BadRequestException("Invalid media transformation");
        current = validateUpload({
          filename: transformed.filename === undefined ? filename : transformed.filename,
          mimeType: transformed.mimeType === undefined ? mimeType : transformed.mimeType,
          contentBase64: transformed.contentBase64
        });
      }
    }

    const { filename, mimeType, bytes } = current;
    const storage = this.storage;
    const stored = await storage.put(bytes, { filename, path: "", mimeType, size: bytes.length });
    let record: unknown;
    try {
      record = await this.createRecord("files", stored, user);
    } catch (error) {
      // A transport/commit failure can be ambiguous. Preserve bytes unless
      // the application explicitly rejected the transaction and no reference exists.
      if (error instanceof BadRequestException) {
        try {
          const reference = await this.prisma.fileAsset.findFirst({ where: { path: stored.path }, select: { id: true } });
          if (!reference) await storage.delete(stored.path);
          else console.warn("Upload bytes retained for operator reconciliation");
        } catch { console.warn("Upload bytes retained for operator reconciliation"); }
      } else console.warn("Upload bytes retained for operator reconciliation");
      throw error;
    }

    for (const mediaHook of mediaHooks) {
      try {
        await mediaHook.afterStore?.({
          fileId: String((record as Record<string, unknown>).id ?? ""),
          filename, mimeType, size: bytes.length, user: hookUser
        });
      } catch {
        // The file and metadata are committed. Reporting a failed upload would invite duplicates.
        console.warn("Post-commit media hook failed; operator review required");
      }
    }

    return record as Record<string, unknown>;
  }

  async downloadFile(id: string, user: UserContext) {
    this.authorizedResource("files", user, "read");
    const file = await this.prisma.fileAsset.findUnique({where:{id}});
    if (!file) throw new NotFoundException("File not found");
    const resource = this.authorizedResource("files",user,"read");
    if (isOutOfListScope(resource,user,file)) throw new NotFoundException("File not found");
    try { return {filename:file.filename, bytes:await this.storage.read(file.path)}; }
    catch { throw new NotFoundException("File unavailable"); }
  }

  private bulkErrorMessage(err: unknown): string {
    if (err instanceof HttpException) {
      const r = err.getResponse();
      if (typeof r === "string") return r;
      if (r && typeof r === "object" && "message" in r) {
        const m = (r as { message: unknown }).message;
        if (Array.isArray(m)) return m.join(", ");
        if (typeof m === "string") return m;
      }
      return err.message;
    }
    if (err instanceof Error) return err.message;
    return "Request failed";
  }

  private authorizedResource(name: string, user: UserContext, action: keyof ResourceConfig["permissions"]) {
    const resource = getResource(name);
    if (!resource) throw new NotFoundException({ message: "Resource not found", code: "RESOURCE_NOT_FOUND" });
    const permission = resource.permissions[action];
    if (!permission || !has(user, permission)) throw new ForbiddenException({ message: "Missing permission", code: "PERMISSION_DENIED" });
    return resource;
  }

  private delegate(resource: ResourceConfig): PrismaDelegate {
    const delegate = (this.prisma as unknown as Record<string, PrismaDelegate>)[resource.model];
    if (!delegate) throw new NotFoundException({ message: "Prisma model not found", code: "MODEL_NOT_FOUND" });
    return delegate;
  }

  /** Write an audit log entry outside a transaction (used by the action handler). */
  private audit(userId: string, resource: string, resourceId: string | undefined, action: string, before: unknown, after: unknown) {
    return this.prisma.auditLog.create({ data: { userId, resource, resourceId, action, before: before as object, after: after as object } });
  }

}
