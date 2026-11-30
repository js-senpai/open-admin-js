"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { AppShell } from "../../../../../components/app-shell";
import { useResourceAccess } from "../../../../../components/resource-access-context";
import { ResourceForm } from "../../../../../components/resource-form";
import { api, type ResourceMeta } from "../../../../../lib/api";

function ResourceContent() {
  const params = useParams<{ resource: string; id: string }>();
  const resourceName = useMemo(() => String(params.resource ?? ""), [params.resource]);
  const id = useMemo(() => String(params.id ?? ""), [params.id]);
  const routeKey = JSON.stringify([resourceName, id]);
  const [state, setState] = useState<{ key: string; resource?: ResourceMeta; record?: Record<string, unknown>; error?: string } | null>(null);
  const current = state?.key === routeKey ? state : null;
  const [retry, setRetry] = useState(0);
  const {resource: access, loading: accessLoading} = useResourceAccess(current?.resource);

  useEffect(() => {
    const controller = new AbortController();
    setState(null);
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
  }, [routeKey, resourceName, id, retry]);

  return (
    <>
      {current?.resource && accessLoading ? <div role="status">Checking access…</div> : current?.resource && !access?.permissions.update ? <div role="alert" className="rounded-xl border border-slate-200 p-4">You do not have permission to edit this resource.</div> : access && current?.record ? (
        <ResourceForm key={routeKey} resource={access} mode="edit" recordId={id} initialData={current?.record} />
      ) : current?.error ? (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{current.error} <button type="button" className="btn-ghost ml-2" onClick={() => { setState(null); setRetry(value => value + 1); }}>Retry</button></div>
      ) : (
        <div role="status" className="rounded-2xl border border-slate-200 p-4 text-sm text-slate-500 dark:border-slate-700">Loading record...</div>
      )}
    </>
  );
}

export default function EditResourcePage() { return <AppShell><ResourceContent /></AppShell>; }
