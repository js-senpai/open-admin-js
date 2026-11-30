"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { AppShell } from "../../../../../components/app-shell";
import { ResourceForm } from "../../../../../components/resource-form";
import { api, type ResourceMeta } from "../../../../../lib/api";

export default function EditResourcePage() {
  const params = useParams<{ resource: string; id: string }>();
  const resourceName = useMemo(() => String(params.resource ?? ""), [params.resource]);
  const id = useMemo(() => String(params.id ?? ""), [params.id]);
  const routeKey = JSON.stringify([resourceName, id]);
  const [state, setState] = useState<{ key: string; resource?: ResourceMeta; record?: Record<string, unknown>; error?: string } | null>(null);
  const current = state?.key === routeKey ? state : null;

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const all = await api<ResourceMeta[]>("/admin/resources", { signal: controller.signal });
        const match = all.find((item) => item.name === resourceName);
        if (!match) throw new Error("Resource not found or no access granted.");
        if (controller.signal.aborted) return;
        const record = await api<Record<string, unknown>>(`/admin/resources/${encodeURIComponent(resourceName)}/${encodeURIComponent(id)}`, { signal: controller.signal });
        if (!controller.signal.aborted) setState({ key: routeKey, resource: match, record });
      } catch (error) {
        if (!controller.signal.aborted) setState({ key: routeKey, error: error instanceof Error ? error.message : "Failed to load record" });
      }
    }
    void load();
    return () => controller.abort();
  }, [routeKey, resourceName, id]);

  return (
    <AppShell>
      {current?.resource && current.record ? (
        <ResourceForm key={routeKey} resource={current.resource} mode="edit" recordId={id} initialData={current.record} />
      ) : current?.error ? (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{current.error}</div>
      ) : (
        <div role="status" className="rounded-2xl border border-slate-200 p-4 text-sm text-slate-500 dark:border-slate-700">Loading record...</div>
      )}
    </AppShell>
  );
}
