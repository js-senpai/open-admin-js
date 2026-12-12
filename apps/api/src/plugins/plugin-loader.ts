import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import type { OpenAdminPlugin, OpenAdminPluginModule, PluginRegistrationContext, PluginSurfaceRegistry } from "@openadminjs/plugin-sdk";
import { Logger } from "@nestjs/common";
import { registerResourceHooks, unregisterResourceHooksBySource } from "../resources/resource-hooks.registry";
import { bundledOpenAdminPlugins } from "./bundled/registry";
import { getManifestCandidateStrings, toAbsoluteManifestPath } from "./manifest-path";
import { pluginManifestSchema, type PluginManifestEntry } from "./manifest.schema";
import { pluginRuntime } from "./plugin-runtime";

const log = new Logger("OpenAdminPlugins");

const require = createRequire(import.meta.url);
const activePlugins = new Set<string>();
const startingPlugins = new Set<string>();

function readManifest(): unknown | undefined {
  for (const candidate of getManifestCandidateStrings()) {
    const path = toAbsoluteManifestPath(candidate);
    if (existsSync(path)) {
      log.log(`Loading plugin manifest: ${path}`);
      return JSON.parse(readFileSync(path, "utf8")) as unknown;
    }
  }
  return undefined;
}

/** Clears the main module entry so the next `require` re-reads from disk (e.g. after `pnpm add`). */
export function invalidateNpmPluginMainModule(packageSpec: string): void {
  try {
    const resolved = require.resolve(packageSpec);
    delete require.cache[resolved];
  } catch {
    /* not resolved yet — fine */
  }
}

function resolveNpmPlugin(entry: PluginManifestEntry): OpenAdminPlugin {
  const spec = entry.package!;
  if (process.env.NODE_ENV === "production" && (spec.includes("..") || spec.startsWith(".") || spec.startsWith("/"))) {
    throw new Error(`Refusing to load plugin package path in production: ${entry.id}`);
  }
  const mod = require(spec) as OpenAdminPluginModule;
  const plugin = mod.openAdminPlugin ?? mod.default;
  if (!plugin) {
    throw new Error(`Package "${spec}" has no openAdminPlugin or default export (${entry.id})`);
  }
  if (plugin.id !== entry.id) {
    log.warn(`Plugin manifest id "${entry.id}" differs from plugin.id "${plugin.id}" — manifest id is used as source label`);
  }
  return plugin;
}

function resolveBundledPlugin(entry: PluginManifestEntry): OpenAdminPlugin {
  const key = entry.bundled!;
  const plugin = Object.hasOwn(bundledOpenAdminPlugins, key) ? bundledOpenAdminPlugins[key] : undefined;
  if (!plugin) {
    throw new Error(`Unknown bundled plugin "${key}" for ${entry.id}. Known: ${Object.keys(bundledOpenAdminPlugins).join(", ")}`);
  }
  return plugin;
}

function createContext(entry: PluginManifestEntry, stage: (publish: () => void) => void): PluginRegistrationContext {
  const config = (entry.config ?? {}) as Record<string, unknown>;
  const capabilities = new Set(entry.capabilities ?? []);
  const ensureCap = (name: string) => {
    if (!capabilities.has(name as never)) {
      throw new Error(`Plugin "${entry.id}" attempted to use capability "${name}" but it is not declared in manifest.`);
    }
  };
  const registerSurface = (surface: PluginSurfaceRegistry) => {
    if (surface.resource) {
      ensureCap("resource.hooks");
      throw new Error('Use registerResourceHooks(resourceName, hooks) for resource lifecycle hooks.');
    }
    if (surface.api) {
      const hasRoutes = Boolean(surface.api.routes?.length);
      if (hasRoutes) ensureCap("api.routes");
      if (!hasRoutes || surface.api.beforeRequest || surface.api.afterRequest) ensureCap("api.hooks");
    }
    if (surface.media) ensureCap("media.pipeline");
    if (surface.seo) ensureCap("seo.extend");
    if (surface.jobs?.length) ensureCap("jobs.run");
    if (surface.adminUi?.length) ensureCap("admin.ui.extend");
    // Snapshot registration containers so subsequent caller edits do not add unchecked surfaces.
    const snapshot: PluginSurfaceRegistry = {
      api: surface.api && { ...surface.api, routes: surface.api.routes?.map(route => ({ ...route })) },
      media: surface.media && { ...surface.media },
      seo: surface.seo && { ...surface.seo },
      jobs: surface.jobs?.map(job => ({ ...job })),
      adminUi: surface.adminUi?.map(extension => ({ ...extension }))
    };
    stage(() => pluginRuntime.register(entry.id, snapshot));
  };
  return {
    pluginId: entry.id,
    config,
    trustMode: entry.trustMode ?? "trusted",
    capabilities: [...capabilities],
    registerResourceHooks: (resourceName, hooks, options) => {
      ensureCap("resource.hooks");
      const snapshot = { ...hooks };
      const registration = { replace: options?.replace, source: entry.id, restoreOnRemove: true };
      stage(() => registerResourceHooks(resourceName, snapshot, registration));
    },
    registerSurface
  };
}

/** Register hooks for one manifest entry (same as bootstrap). Throws on failure. */
export async function applyManifestPluginEntry(entry: PluginManifestEntry): Promise<void> {
  if (entry.enabled === false) return;
  if (entry.trustMode === "sandboxed") throw new Error("Sandboxed plugins are unsupported: Node modules are not isolated");
  if (entry.id === "core") throw new Error("Reserved plugin source: core");
  if (activePlugins.has(entry.id) || startingPlugins.has(entry.id)) {
    throw new Error(`Plugin "${entry.id}" is already active or starting`);
  }
  startingPlugins.add(entry.id);
  const registrations: (() => void)[] = [];
  let accepting = true;
  let publishing = false;
  try {
    const plugin = entry.bundled ? resolveBundledPlugin(entry) : resolveNpmPlugin(entry);
    const ctx = createContext(entry, publish => {
      if (!accepting) throw new Error("Plugin registration is closed");
      registrations.push(publish);
    });
    await plugin.register(ctx);
    if (plugin.onStart) await plugin.onStart(ctx);
    accepting = false;
    // No awaits during publication: readers see either the old state or the full registration.
    publishing = true;
    for (const publish of registrations) publish();
    activePlugins.add(entry.id);
    log.log(`Loaded plugin ${entry.id} (${entry.bundled ? `bundled:${entry.bundled}` : `package:${entry.package}`})`);
  } catch (error) {
    if (publishing) {
      unregisterResourceHooksBySource(entry.id);
      pluginRuntime.removeBySource(entry.id);
      activePlugins.delete(entry.id);
    }
    throw error;
  } finally {
    accepting = false;
    registrations.length = 0;
    startingPlugins.delete(entry.id);
  }
}

/** Drop all hook registrations attributed to this plugin id (before re-apply or disable). */
export function removeManifestPluginHooks(pluginId: string): void {
  if (pluginId === "core") throw new Error("Reserved plugin source: core");
  if (startingPlugins.has(pluginId)) throw new Error("Cannot remove a starting plugin");
  unregisterResourceHooksBySource(pluginId);
  pluginRuntime.removeBySource(pluginId);
  activePlugins.delete(pluginId);
  log.log(`Removed runtime hooks for plugin ${pluginId}`);
}

export async function loadPluginsFromManifest(): Promise<void> {
  const raw = readManifest();
  if (!raw) {
    log.log("No plugins.manifest.json found — skipping plugins");
    return;
  }
  const parsed = pluginManifestSchema.safeParse(raw);
  if (!parsed.success) {
    log.error(`Invalid plugins.manifest.json: ${parsed.error.message}`);
    return;
  }
  const manifest = parsed.data;
  for (const entry of manifest.plugins) {
    if (entry.enabled === false) continue;
    try {
      await applyManifestPluginEntry(entry);
    } catch (e) {
      log.error(`Failed to load plugin ${entry.id}: ${(e as Error).message}`);
      if (process.env.NODE_ENV === "production") throw e;
    }
  }
}
