import { afterEach, describe, expect, it, vi } from "vitest";
import { applyManifestPluginEntry, removeManifestPluginHooks } from "./plugin-loader";
import { bundledOpenAdminPlugins } from "./bundled/registry";
import { pluginManifestEntrySchema, pluginManifestSchema } from "./manifest.schema";
import { pluginRuntime } from "./plugin-runtime";
import { getResourceHookChain, registerResourceHooks, unregisterResourceHooksBySource } from "../resources/resource-hooks.registry";
import type { OpenAdminPlugin, PluginRegistrationContext, PluginSurfaceRegistry } from "@openadminjs/plugin-sdk";

const id = "test.registration";
const resource = "test-registration-resource";
const entry = (capabilities: string[] = []) => pluginManifestEntrySchema.parse({ id, bundled: "test-registration", capabilities });
function fixture(register: OpenAdminPlugin["register"], onStart?: OpenAdminPlugin["onStart"]) {
  bundledOpenAdminPlugins["test-registration"] = { id, version: "1.0.0", register, onStart };
}
afterEach(() => {
  removeManifestPluginHooks(id);
  unregisterResourceHooksBySource("test.core");
  delete bundledOpenAdminPlugins["test-registration"];
});

describe("plugin registration boundary", () => {
  it("requires independent route and hook capabilities", async () => {
    fixture(({ registerSurface }) => registerSurface({ api: {
      routes: [{ method: "GET", path: "/test", handler: () => null }],
      beforeRequest: () => undefined
    }}));
    await expect(applyManifestPluginEntry(entry(["api.routes"]))).rejects.toThrow("api.hooks");
    expect(pluginRuntime.getApiHooks()).toHaveLength(0);
    await applyManifestPluginEntry(entry(["api.routes", "api.hooks"]));
    expect(pluginRuntime.getApiHooks()).toHaveLength(1);
  });

  const cases: [string, PluginSurfaceRegistry][] = [
    ["api.hooks", { api: { beforeRequest: () => undefined } }],
    ["api.routes", { api: { routes: [{ method: "GET", path: "/test", handler: () => null }] } }],
    ["media.pipeline", { media: { beforeStore: () => undefined } }],
    ["seo.extend", { seo: { metadata: () => ({}) } }],
    ["jobs.run", { jobs: [{ name: "test-job", handler: () => null }] }],
    ["admin.ui.extend", { adminUi: [{ kind: "widget", id: "test-widget", title: "Test" }] }]
  ];
  it.each(cases)("rejects missing %s and accepts the declared capability", async (capability, surface) => {
    fixture(({ registerSurface }) => registerSurface(surface));
    await expect(applyManifestPluginEntry(entry())).rejects.toThrow(capability);
    await applyManifestPluginEntry(entry([capability]));
  });

  it("requires resource.hooks and rejects sandboxed activation before registration", async () => {
    const register = vi.fn((ctx: PluginRegistrationContext) => ctx.registerResourceHooks(resource, {}));
    fixture(register);
    await expect(applyManifestPluginEntry({ ...entry(["resource.hooks"]), trustMode: "sandboxed" })).rejects.toThrow("unsupported");
    expect(register).not.toHaveBeenCalled();
    await expect(applyManifestPluginEntry(entry())).rejects.toThrow("resource.hooks");
    expect(getResourceHookChain(resource)).toHaveLength(0);
  });

  it("rejects an overlapping activation and removal while startup is pending", async () => {
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    fixture(() => gate);
    const pending = applyManifestPluginEntry(entry());
    try {
      await expect(applyManifestPluginEntry(entry())).rejects.toThrow("already");
      expect(() => removeManifestPluginHooks(id)).toThrow("starting");
    } finally {
      release();
      await pending;
    }
  });

  it("snapshots route and hook registration containers", async () => {
    const surface: PluginSurfaceRegistry = { api: { routes: [{ method: "GET", path: "/test", handler: () => null }] } };
    fixture(ctx => {
      ctx.registerSurface(surface);
      surface.api!.beforeRequest = () => undefined;
      surface.api!.routes!.push({ method: "POST", path: "/late", handler: () => null });
    });
    await applyManifestPluginEntry(entry(["api.routes"]));
    expect(pluginRuntime.getApiHooks()[0]?.beforeRequest).toBeUndefined();
    expect(pluginRuntime.getApiHooks()[0]?.routes).toHaveLength(1);
  });

  it("does not expose staged hooks while onStart is pending and rolls back failure", async () => {
    const original = { beforeCreate: vi.fn() };
    registerResourceHooks(resource, original, { source: "test.core" });
    fixture(({ registerResourceHooks, registerSurface }) => {
      registerResourceHooks(resource, { beforeCreate: vi.fn() }, { replace: true });
      registerSurface({ seo: { metadata: () => ({}) } });
    }, async () => {
      expect(getResourceHookChain(resource).map(x => x.hooks)).toEqual([original]);
      expect(pluginRuntime.getSeoHooks()).toHaveLength(0);
      throw new Error("startup failed");
    });
    await expect(applyManifestPluginEntry(entry(["resource.hooks", "seo.extend"]))).rejects.toThrow("startup failed");
    expect(getResourceHookChain(resource).map(x => x.hooks)).toEqual([original]);
    expect(pluginRuntime.getSeoHooks()).toHaveLength(0);
  });

  it("restores previous hooks after a successful replacement is removed", async () => {
    const original = { beforeCreate: vi.fn() };
    const replacement = { beforeCreate: vi.fn() };
    registerResourceHooks(resource, original, { source: "test.core" });
    fixture(ctx => ctx.registerResourceHooks(resource, replacement, { replace: true }));
    await applyManifestPluginEntry(entry(["resource.hooks"]));
    expect(getResourceHookChain(resource).map(x => x.hooks)).toEqual([replacement]);
    removeManifestPluginHooks(id);
    expect(getResourceHookChain(resource).map(x => x.hooks)).toEqual([original]);
  });

  it("rejects duplicate activation and late registration", async () => {
    let captured: PluginRegistrationContext | undefined;
    fixture(ctx => { captured = ctx; });
    await applyManifestPluginEntry(entry(["seo.extend"]));
    await expect(applyManifestPluginEntry(entry(["seo.extend"]))).rejects.toThrow("already");
    expect(() => captured!.registerSurface({ seo: { metadata: () => ({}) } })).toThrow("closed");
    removeManifestPluginHooks(id);
    await applyManifestPluginEntry(entry(["seo.extend"]));
  });

  it("rejects duplicate manifest ids and reserved core source", () => {
    expect(pluginManifestSchema.safeParse({ version: 1, plugins: [entry(), entry()] }).success).toBe(false);
    expect(pluginManifestEntrySchema.safeParse({ id: "core", bundled: "hello" }).success).toBe(false);
  });
});

