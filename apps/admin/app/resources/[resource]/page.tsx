"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { AppShell } from "../../../components/app-shell";
import { useResourceAccess } from "../../../components/resource-access-context";
import { ResourceTable, type PaginationMeta, type SortState } from "../../../components/resource-table";
import { api, type ResourceMeta } from "../../../lib/api";
import { appendFilters, validateFilters, validPageSize, maxReachablePage, type ResourceFilter } from "../../../lib/resource-list-query";

type ListResponse = { data: Record<string, unknown>[]; meta: PaginationMeta };
const PAGE_SIZE = 20;
const EMPTY_ROWS: Record<string, unknown>[] = [];

function ResourceList({ resource }: { resource: ResourceMeta }) {
  const {resource: access} = useResourceAccess(resource);
  const [query, setQuery] = useState<{ search: string; sort: SortState; page: number; limit: number; filters: ResourceFilter[] }>(() => ({
    search: "", page: 1, limit: PAGE_SIZE, filters: [],
    sort: resource.fields.order?.sortable && resource.fields.order.type === "number" ? { field: "order", dir: "asc" } : null
  }));
  const [revision, setRevision] = useState(0);
  const search = query.search.trim();
  const key = JSON.stringify([resource.name, search, query.sort, query.page, query.limit, query.filters, revision]);
  const [result, setResult] = useState<{ key: string; data?: ListResponse; error?: string } | null>(null);
  const current = result?.key === key ? result : null;
  const refresh = useCallback(() => { setRevision(value => value + 1); }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const qs = new URLSearchParams({ page: String(query.page), limit: String(query.limit) });
      if (search) qs.set("search", search);
      if (query.sort) qs.set("sort", query.sort.field + ":" + query.sort.dir);
      try { appendFilters(qs, resource.fields, query.filters); } catch (error) {
        setResult({ key, error: error instanceof Error ? error.message : "Invalid filters" });
        return;
      }
      api<ListResponse>("/admin/resources/" + encodeURIComponent(resource.name) + "?" + qs, { signal: controller.signal })
        .then(data => {
          if (controller.signal.aborted) return;
          if (!Array.isArray(data?.data) || !data.meta || !Number.isSafeInteger(data.meta.pages) || data.meta.pages < 1 || !Number.isSafeInteger(data.meta.total) || data.meta.total < 0 || data.meta.page !== query.page || data.meta.limit !== query.limit) throw Error("Invalid list response");
          const last = maxReachablePage(data.meta.pages, query.limit);
          if (query.page > last) {
            setQuery(previous => previous === query ? { ...previous, page: last } : previous);
            return;
          }
          setResult({ key, data });
        })
        .catch(error => {
          if (!controller.signal.aborted) setResult({ key, error: error instanceof Error ? error.message : "Failed to load records" });
        });
    }, search ? 250 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [key, resource.name, resource.fields, search, query.page, query.sort, query.limit, query.filters]);

  return <ResourceTable
    resource={access ?? resource}
    rows={current?.data?.data ?? EMPTY_ROWS}
    search={query.search}
    onSearchChange={value => { setQuery(previous => ({ ...previous, search: value.slice(0, 256), page: 1 })); refresh(); }}
    sort={query.sort}
    onSortChange={sort => { setQuery(previous => ({ ...previous, sort, page: 1 })); refresh(); }}
    filters={query.filters}
    onFiltersChange={filters => { if (!validateFilters(resource.fields, filters)) { setQuery(previous => ({ ...previous, filters, page: 1 })); refresh(); } }}
    pageSize={query.limit}
    onPageSizeChange={limit => { if (validPageSize(limit)) { setQuery(previous => ({ ...previous, limit, page: 1 })); refresh(); } }}
    pagination={current?.data?.meta}
    onPageChange={page => { if (Number.isSafeInteger(page) && page >= 1 && page <= maxReachablePage(current?.data?.meta.pages ?? 1, query.limit)) { setQuery(previous => ({ ...previous, page })); refresh(); } }}
    loading={!current}
    error={current?.error}
    onRefresh={refresh}
  />;
}

function ResourceContent({ name }: { name: string }) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ resource?: ResourceMeta; error?: string } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    api<ResourceMeta[]>("/admin/resources", { signal: controller.signal })
      .then(resources => {
        if (controller.signal.aborted) return;
        const resource = resources.find(item => item.name === name);
        setResult(resource ? { resource } : { error: "Resource not found or no access granted." });
      })
      .catch(error => {
        if (!controller.signal.aborted) setResult({ error: error instanceof Error ? error.message : "Failed to load resources" });
      });
    return () => controller.abort();
  }, [name, revision]);
  if (result?.error) return <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
    {result.error} <button type="button" className="btn-ghost ml-2" onClick={() => { setResult(null); setRevision(value => value + 1); }}>Retry</button>
  </div>;
  if (!result?.resource) return <div role="status" className="space-y-5"><span className="sr-only">Loading resource…</span><div className="skeleton h-8 w-48 rounded-xl" /><div className="skeleton h-64 rounded-2xl" /></div>;
  return <ResourceList resource={result.resource} />;
}

export default function ResourcePage() {
  const params = useParams<{ resource: string }>();
  const name = String(params.resource ?? "");
  return <AppShell><ResourceContent key={name} name={name} /></AppShell>;
}
