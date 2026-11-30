"use client";

import Link from "next/link";
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2
} from "lucide-react";
import type { ResourceMeta } from "../lib/api";
import { api } from "../lib/api";
import { buildFormPayload, normalizeValue } from "../lib/resource-form-payload";
import { ResourceFilters } from "./resource-filters";
import { PAGE_SIZES, maxReachablePage, pageWindow, type ResourceFilter } from "../lib/resource-list-query";
import { loadColumnOrder, loadDensity, saveColumnOrder, saveDensity, type TableDensity } from "../lib/resource-table-prefs";

export type SortState = { field: string; dir: "asc" | "desc" } | null;

export type PaginationMeta = {
  page: number;
  limit: number;
  total: number;
  pages: number;
};

type FieldEntry = [string, ResourceMeta["fields"][string]];

type Props = {
  resource: ResourceMeta;
  rows: Record<string, unknown>[];
  search?: string;
  onSearchChange?: (value: string) => void;
  sort?: SortState;
  onSortChange?: (sort: SortState) => void;
  filters?: ResourceFilter[];
  onFiltersChange?: (filters: ResourceFilter[]) => void;
  pageSize?: number;
  onPageSizeChange?: (size: number) => void;
  pagination?: PaginationMeta;
  onPageChange?: (page: number) => void;
  loading?: boolean;
  error?: string | null;
  onRefresh?: () => void | Promise<void>;
};

function format(value: unknown, type?: string) {
  if (value == null) return "-";
  if (type === "datetime" || type === "date") return new Date(String(value)).toLocaleString();
  if (type === "boolean") return value ? "Yes" : "No";
  return String(value);
}

function statusBadgeClass(value: string) {
  const v = value.toLowerCase();
  if (v === "published" || v === "active" || v === "completed") return "badge badge-green";
  if (v === "draft" || v === "inactive" || v === "pending") return "badge badge-slate";
  if (v === "archived" || v === "failed") return "badge badge-red";
  if (v === "processing" || v === "review") return "badge badge-yellow";
  return "badge badge-blue";
}

function SkeletonRow({ cols }: { cols: number }) {
  return (
    <tr>
      {Array.from({ length: cols }).map((_, i) => (
        <td key={i} className="px-4 py-3.5">
          <div className="skeleton h-4" style={{ width: `${50 + ((i * 23) % 40)}%` }} />
        </td>
      ))}
      <td className="px-4 py-3.5 text-right">
        <div className="skeleton ml-auto h-6 w-12 rounded-lg" />
      </td>
    </tr>
  );
}

function SortIcon({ field, sort }: { field: string; sort?: SortState }) {
  if (!sort || sort.field !== field) return <ArrowUpDown className="h-3 w-3 text-slate-300 group-hover:text-slate-400" />;
  return sort.dir === "asc"
    ? <ArrowUp className="h-3 w-3 text-[#426b1d]" />
    : <ArrowDown className="h-3 w-3 text-[#426b1d]" />;
}

function visibleColumn(field: ResourceMeta["fields"][string]) {
  return field.list !== false && !field.sensitive && !["hidden", "password"].includes(field.type);
}

function canInlineEdit(field: ResourceMeta["fields"][string], canUpdate: boolean): boolean {
  if (!canUpdate || field.edit === false || !visibleColumn(field)) return false;
  return ["text", "number", "boolean", "select", "badge"].includes(field.type);
}

export function ResourceTable({
  resource,
  rows,
  search = "",
  onSearchChange,
  sort,
  onSortChange,
  filters = [],
  onFiltersChange,
  pageSize = 20,
  onPageSizeChange,
  pagination,
  onPageChange,
  loading = false,
  error,
  onRefresh
}: Props) {
  const canUpdate = Boolean(resource.permissions.update);
  const listFieldEntries = useMemo(
    () => Object.entries(resource.fields).filter(([, f]) => visibleColumn(f)).slice(0, 12) as FieldEntry[],
    [resource.fields]
  );
  const defaultColumnKeys = useMemo(() => listFieldEntries.map(([n]) => n), [listFieldEntries]);

  const [columnOrder, setColumnOrder] = useState<string[]>(defaultColumnKeys);
  const [density, setDensity] = useState<TableDensity>("comfortable");
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [inlineBusy, setInlineBusy] = useState<string | null>(null);
  const [tableMessage, setTableMessage] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ rowId: string; field: string; value: string } | null>(null);
  const [dragRowId, setDragRowId] = useState<string | null>(null);
  const [dragCol, setDragCol] = useState<string | null>(null);
  const mutationRef = useRef(false);
  const inlineErrorId = useId();
  const [reorderBusy, setReorderBusy] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const restoreFocus = useRef<string | null>(null);
  const tableRef = useRef<HTMLDivElement>(null);
  const [editingRows, setEditingRows] = useState<typeof rows | null>(null);
  const editingCurrent = editingRows === rows && !loading && !error ? editing : null;
  const busy = Boolean(inlineBusy || bulkBusy || reorderBusy);
  const actionsDisabled = busy || loading || Boolean(error);

  const listReorderEnabled =
    resource.fields.order?.type === "number" && canInlineEdit(resource.fields.order, canUpdate) && !search.trim() && !filters.length && sort?.field === "order" && sort.dir === "asc";
  const bulkEnabled =
    Boolean(resource.permissions.delete) || Boolean(resource.actions && Object.keys(resource.actions).length > 0);

  useEffect(() => {
    setColumnOrder(loadColumnOrder(resource.name, defaultColumnKeys));
    setDensity(loadDensity(resource.name));
  }, [resource.name, defaultColumnKeys]);

  useEffect(() => {
    setSelected(new Set());
    setEditing(null);
    setInlineError(null);
    setDragRowId(null);
  }, [resource.name, rows, search, sort, pagination?.page]);

  useEffect(() => {
    if (editingCurrent || busy || loading || !restoreFocus.current) return;
    const key = restoreFocus.current;
    restoreFocus.current = null;
    const buttons = tableRef.current?.querySelectorAll<HTMLButtonElement>("button[data-edit-key]");
    Array.from(buttons ?? []).find(button => button.dataset.editKey === key)?.focus();
  }, [editingCurrent, busy, loading]);

  const fields = useMemo(() => {
    const map = new Map(listFieldEntries);
    const ordered: FieldEntry[] = [];
    for (const key of columnOrder) {
      const f = map.get(key);
      if (f && !ordered.some(([name]) => name === key)) ordered.push([key, f]);
    }
    for (const [k, f] of listFieldEntries) {
      if (!ordered.some(([n]) => n === k)) ordered.push([k, f]);
    }
    return ordered.slice(0, 12);
  }, [columnOrder, listFieldEntries, resource.fields]);

  const padClass = density === "compact" ? "px-3 py-2" : "px-4 py-3.5";
  const textClass = density === "compact" ? "text-xs" : "text-sm";

  function handleSort(name: string) {
    if (!onSortChange || mutationRef.current) return;
    const field = resource.fields[name];
    if (!field?.sortable) return;
    if (sort?.field === name) {
      onSortChange({ field: name, dir: sort.dir === "asc" ? "desc" : "asc" });
    } else {
      onSortChange({ field: name, dir: "asc" });
    }
  }

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAllOnPage() {
    const pageIds = rows.map((r) => String(r.id)).filter(Boolean);
    const allOn = pageIds.length > 0 && pageIds.every((id) => selected.has(id));
    setSelected(() => {
      if (allOn) return new Set();
      return new Set(pageIds);
    });
  }

  const persistReorder = useCallback(
    async (orderedIds: string[]) => {
      if (mutationRef.current || loading || error || editingCurrent) return;
      mutationRef.current = true;
      setReorderBusy(true);
      const base =
        pagination && pagination.limit ? Math.max(0, (pagination.page - 1) * pagination.limit) : 0;
      try {
        await api(`/admin/resources/${resource.name}/reorder`, {
          method: "POST",
          body: JSON.stringify({ ids: orderedIds, baseIndex: base })
        });
        setTableMessage(null);
        await onRefresh?.();
      } catch (e) {
        setTableMessage(e instanceof Error ? e.message : "Reorder failed");
      } finally { mutationRef.current = false; setReorderBusy(false); }
    },
    [resource.name, pagination, onRefresh, loading, error, editingCurrent]
  );

  const onRowDragStart = (id: string) => { if (!actionsDisabled && !editingCurrent) setDragRowId(id); };
  const onRowDragEnd = () => setDragRowId(null);

  const onRowDrop = (targetId: string) => {
    if (!listReorderEnabled || actionsDisabled || editingCurrent || !dragRowId || dragRowId === targetId) return;
    const ids = rows.map((r) => String(r.id));
    const from = ids.indexOf(dragRowId);
    const to = ids.indexOf(targetId);
    if (from < 0 || to < 0) return;
    const next = [...rows];
    const removed = next.splice(from, 1);
    const moved = removed[0];
    if (moved === undefined) return;
    next.splice(to, 0, moved);
    void persistReorder(next.map((r) => String(r.id)));
    setDragRowId(null);
  };

  const runBulkAction = async (action: string) => {
    const ids = [...selected];
    if (!ids.length || mutationRef.current || loading || error || editingCurrent) return;
    mutationRef.current = true;
    setBulkBusy(true);
    setTableMessage(null);
    try {
      const res = await api<{ ok: number; failures: { id: string; message: string }[] }>(`/admin/resources/${resource.name}/bulk`, {
        method: "POST",
        body: JSON.stringify({ action, ids })
      });
      if (res.failures?.length) {
        setTableMessage(`${res.ok} ok, ${res.failures.length} failed: ${res.failures[0]?.message ?? ""}`);
      } else {
        setTableMessage(`Applied to ${res.ok} record(s).`);
      }
      setSelected(new Set());
      await onRefresh?.();
    } catch (e) {
      setTableMessage(e instanceof Error ? e.message : "Bulk action failed");
    } finally {
      mutationRef.current = false;
      setBulkBusy(false);
    }
  };

  function closeInline(rowId: string, name: string) {
    restoreFocus.current = JSON.stringify([rowId, name]);
    setEditing(null);
    setInlineError(null);
  }

  const saveInline = async (rowId: string, fieldName: string, raw: string, field: ResourceMeta["fields"][string]) => {
    if (mutationRef.current || !editingCurrent || editingCurrent.rowId !== rowId || editingCurrent.field !== fieldName ||
        !canInlineEdit(field, canUpdate)) return;
    const row = rows.find(item => String(item.id ?? "") === rowId);
    if (!row) return;
    const result = buildFormPayload({ [fieldName]: field }, "edit", { [fieldName]: raw }, row);
    const issue = result.errors[fieldName]?.[0];
    if (issue) { setInlineError(issue); return; }
    if (!Object.keys(result.payload).length) { closeInline(rowId, fieldName); return; }
    mutationRef.current = true;
    setInlineBusy(JSON.stringify([rowId, fieldName]));
    setInlineError(null);
    try {
      await api("/admin/resources/" + encodeURIComponent(resource.name) + "/" + encodeURIComponent(rowId), {
        method: "PATCH", body: JSON.stringify(result.payload)
      });
      closeInline(rowId, fieldName);
      try { await onRefresh?.(); }
      catch { setTableMessage("Saved, but could not refresh records. Refresh the list before editing again."); }
    } catch (e) {
      setInlineError((e instanceof Error ? e.message : "Update failed") + ". Check the record before retrying.");
    } finally {
      mutationRef.current = false;
      setInlineBusy(null);
    }
  };

  const densityToggle = () => {
    const next = density === "comfortable" ? "compact" : "comfortable";
    setDensity(next);
    saveDensity(resource.name, next);
  };

  const onColDragStart = (name: string) => setDragCol(name);
  const onColDragEnd = () => setDragCol(null);
  const onColDrop = (target: string) => {
    if (!dragCol || dragCol === target) return;
    const keys = fields.map(([n]) => n);
    const from = keys.indexOf(dragCol);
    const to = keys.indexOf(target);
    if (from < 0 || to < 0) return;
    const next = [...keys];
    const removed = next.splice(from, 1);
    const c = removed[0];
    if (c === undefined) return;
    next.splice(to, 0, c);
    setColumnOrder(next);
    saveColumnOrder(resource.name, next);
    setDragCol(null);
  };

  const extraCols = (bulkEnabled ? 1 : 0) + (listReorderEnabled ? 1 : 0) + 1;

  return (
    <div ref={tableRef} className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between animate-in stagger-1">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#426b1d]">Resource</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {resource.label}
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Manage and search {resource.label.toLowerCase()} records.
            {pagination && (
              <span className="ml-1 font-medium text-slate-700 dark:text-slate-300">{pagination.total} total</span>
            )}
          </p>
        </div>
        {resource.permissions.create && (
          <Link href={`/resources/${resource.name}/create`} className="btn-primary shrink-0">
            <Plus className="h-4 w-4" />
            Create {resource.label}
          </Link>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 animate-in stagger-2">
        <div className="flex min-w-[200px] flex-1 items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-[0_1px_3px_rgba(0,0,0,0.04)] transition-all focus-within:border-[#426b1d] focus-within:shadow-[0_0_0_3px_rgba(66,107,29,0.1)] dark:border-slate-700 dark:bg-slate-900">
          <Search className="h-4 w-4 shrink-0 text-slate-400" />
          <input
            type="search"
            aria-label="Search records"
            maxLength={256}
            disabled={busy}
            value={search}
            onChange={(e) => { if (!mutationRef.current) onSearchChange?.(e.target.value); }}
            className="min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400 dark:text-slate-100"
            placeholder={`Search ${resource.label.toLowerCase()}...`}
          />
          {search && (
            <button type="button" disabled={busy} onClick={() => { if (!mutationRef.current) onSearchChange?.(""); }} className="text-xs text-slate-400 hover:text-slate-600">
              Clear
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={densityToggle}
          className="btn-ghost flex items-center gap-2 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          title={density === "comfortable" ? "Switch to compact density" : "Switch to comfortable density"}
        >
          <SlidersHorizontal className="h-4 w-4" />
          <span className="hidden sm:inline">{density === "comfortable" ? "Comfortable" : "Compact"}</span>
        </button>
      </div>

      {selected.size > 0 && bulkEnabled && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#426b1d]/30 bg-[#e6f6d4] px-4 py-3 text-sm dark:border-lime-500/30 dark:bg-slate-800/80">
          <span className="font-semibold text-slate-800 dark:text-slate-200">{selected.size} selected</span>
          {resource.permissions.delete && (
            <button
              type="button"
              disabled={actionsDisabled || Boolean(editingCurrent)}
              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:bg-slate-900 dark:text-red-400"
              onClick={() => {
                if (typeof window !== "undefined" && !window.confirm(`Delete ${selected.size} record(s)?`)) return;
                void runBulkAction("delete");
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          )}
          {resource.actions &&
            Object.entries(resource.actions).map(([key, action]) => (
              <button
                key={key}
                type="button"
                disabled={actionsDisabled || Boolean(editingCurrent)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
                onClick={() => {
                  if (action.confirm && typeof window !== "undefined" && !window.confirm(`Run “${action.label}” on ${selected.size} row(s)?`)) {
                    return;
                  }
                  void runBulkAction(key);
                }}
              >
                {action.label}
              </button>
            ))}
        </div>
      )}

      {onFiltersChange && <ResourceFilters key={resource.name} resource={resource} filters={filters} disabled={busy} onChange={next => { if (!mutationRef.current) onFiltersChange(next); }} />}

      {onRefresh && !error && (
        <button type="button" disabled={actionsDisabled} className="btn-ghost" onClick={() => { if (!mutationRef.current) void onRefresh(); }}>Refresh records</button>
      )}

      {tableMessage && (
        <div role="status" className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-sm text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300">
          {tableMessage}
        </div>
      )}

      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600 fade-in">
          <div className="h-1.5 w-1.5 shrink-0 rounded-full bg-red-500" />
          <span>{error}</span>
          {onRefresh && <button type="button" className="btn-ghost ml-auto" onClick={() => void onRefresh()}>Retry</button>}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_1px_3px_rgba(0,0,0,0.04),0_8px_24px_rgba(0,0,0,0.04)] animate-in stagger-3 dark:border-slate-700 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table aria-busy={loading || busy} className={`w-full text-left ${textClass}`}>
            <thead className="border-b border-slate-100 bg-slate-50/70 dark:border-slate-700 dark:bg-slate-800/50">
              <tr>
                {listReorderEnabled && (
                  <th className={`${padClass} w-8`} aria-hidden />
                )}
                {bulkEnabled && (
                  <th className={`${padClass} w-10`}>
                    <input
                      type="checkbox"
                      className="rounded border-slate-300"
                      checked={rows.length > 0 && rows.every((r) => selected.has(String(r.id)))}
                      disabled={actionsDisabled || Boolean(editingCurrent)}
                      onChange={toggleSelectAllOnPage}
                      aria-label="Select all on this page"
                    />
                  </th>
                )}
                {fields.map(([name, field]) => {
                  const sortable = Boolean(field.sortable) && Boolean(onSortChange);
                  return (
                    <th
                      key={name}
                      draggable
                      onDragStart={() => onColDragStart(name)}
                      onDragEnd={() => onColDragEnd()}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => onColDrop(name)}
                      className={`${padClass} ${sortable ? "cursor-pointer select-none" : "cursor-grab active:cursor-grabbing"}`}
                      scope="col"
                      aria-sort={sortable ? sort?.field === name ? sort.dir === "asc" ? "ascending" : "descending" : "none" : undefined}
                      tabIndex={sortable ? 0 : undefined}
                      onKeyDown={(e) => {if(sortable && (e.key==="Enter"||e.key===" ")){e.preventDefault();handleSort(name);}}}
                      onClick={() => sortable && handleSort(name)}
                    >
                      <div className="group flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        {field.label ?? name}
                        {sortable && <SortIcon field={name} sort={sort} />}
                      </div>
                    </th>
                  );
                })}
                <th className={`${padClass} text-right text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400`}>
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <SkeletonRow
                    key={i}
                    cols={fields.length + (bulkEnabled ? 1 : 0) + (listReorderEnabled ? 1 : 0)}
                  />
                ))
              ) : error ? (
                <tr><td colSpan={fields.length + extraCols} className="px-4 py-8 text-center text-sm text-slate-500">Records unavailable</td></tr>
              ) : rows.length > 0 ? (
                rows.map((row, index) => {
                  const rowId = String(row.id ?? index);
                  return (
                    <tr
                      key={rowId}
                      className={`group transition-colors hover:bg-lime-50/30 dark:hover:bg-slate-800/50 ${dragRowId === rowId ? "opacity-70" : ""}`}
                      onDragOver={(e) => listReorderEnabled && e.preventDefault()}
                      onDrop={() => onRowDrop(rowId)}
                    >
                      {listReorderEnabled && (
                        <td
                          className={`${padClass} w-8 cursor-grab text-slate-400`}
                          draggable={!actionsDisabled && !editingCurrent}
                          onDragStart={() => onRowDragStart(rowId)}
                          onDragEnd={() => onRowDragEnd()}
                          title="Drag to reorder"
                        >
                          <GripVertical className="h-4 w-4" />
                        </td>
                      )}
                      {bulkEnabled && (
                        <td className={padClass}>
                          <input
                            type="checkbox"
                            className="rounded border-slate-300"
                            checked={selected.has(rowId)}
                            disabled={actionsDisabled || Boolean(editingCurrent)}
                            onChange={() => toggleSelect(rowId)}
                            aria-label={`Select row ${rowId}`}
                          />
                        </td>
                      )}
                      {fields.map(([name, field]) => {
                        const key = JSON.stringify([rowId, name]);
                        const editable = canInlineEdit(field, canUpdate) && typeof row.id === "string" && Boolean(row.id);
                        const current = editable && editingCurrent?.rowId === rowId && editingCurrent.field === name ? editingCurrent : null;
                        const cellEdit = () => {
                          if (!editable || mutationRef.current || actionsDisabled || editingCurrent) return;
                          setEditingRows(rows);
                          setInlineError(null);
                          setEditing({ rowId, field: name, value: normalizeValue(row[name], field.type) });
                        };
                        const display = field.type === "badge" || name === "status"
                          ? <span className={statusBadgeClass(format(row[name], field.type))}>{format(row[name], field.type)}</span>
                          : <span className="line-clamp-1 block max-w-[220px]">{format(row[name], field.type)}</span>;
                        return (
                          <td key={name} className={padClass + " text-slate-700 dark:text-slate-300"}>
                            {current ? (
                              <div className="min-w-[9rem] space-y-1">
                                {(() => {
                                  const props = {
                                    "aria-label": "Edit " + name,
                                    "aria-invalid": Boolean(inlineError),
                                    "aria-describedby": inlineError ? inlineErrorId : undefined,
                                    autoFocus: true,
                                    disabled: Boolean(inlineBusy),
                                    className: "input-base max-w-[14rem] py-1 text-xs",
                                    value: current.value,
                                    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
                                      const value = e.target.value;
                                      setInlineError(null);
                                      setEditing(previous => previous ? { ...previous, value } : previous);
                                    },
                                    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement>) => {
                                      if (e.key === "Enter") { e.preventDefault(); void saveInline(rowId, name, current.value, field); }
                                      if (e.key === "Escape" && !mutationRef.current) { e.preventDefault(); closeInline(rowId, name); }
                                    }
                                  };
                                  if (field.type === "boolean") return <select {...props}><option value="">— select —</option><option value="true">Yes</option><option value="false">No</option></select>;
                                  if ((field.type === "select" || field.type === "badge") && field.options?.length) return <select {...props}><option value="">— select —</option>{field.options.map(option => <option key={option} value={option}>{option}</option>)}</select>;
                                  return <input {...props} type={field.type === "number" ? "number" : "text"} step={field.type === "number" ? "any" : undefined} />;
                                })()}
                                {inlineError && <p id={inlineErrorId} role="alert" className="text-xs text-red-600">{inlineError}</p>}
                                <div className="flex gap-1">
                                  <button type="button" className="btn-primary px-2 py-1 text-xs" disabled={Boolean(inlineBusy)} onClick={() => void saveInline(rowId, name, current.value, field)}>{inlineBusy ? "Saving…" : "Save"}</button>
                                  <button type="button" className="btn-ghost px-2 py-1 text-xs" disabled={Boolean(inlineBusy)} onClick={() => { if (!mutationRef.current) closeInline(rowId, name); }}>Cancel</button>
                                </div>
                              </div>
                            ) : editable ? (
                              <button type="button" data-edit-key={key} aria-label={"Edit " + name + " for " + rowId}
                                disabled={actionsDisabled || Boolean(editingCurrent)} onClick={cellEdit}
                                className="max-w-full rounded text-left hover:underline disabled:no-underline">{display}</button>
                            ) : display}
                          </td>
                        );
                      })}
                      <td className={`${padClass} text-right`}>
                        <Link
                          href={`/resources/${resource.name}/${rowId}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 transition-all hover:bg-[#e6f6d4] hover:text-[#426b1d] dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700"
                        >
                          Open
                        </Link>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td className="py-16 text-center" colSpan={fields.length + extraCols}>
                    <div className="flex flex-col items-center gap-3 text-slate-400">
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 dark:bg-slate-800">
                        <Search className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-slate-600 dark:text-slate-400">No records found</p>
                        <p className="mt-0.5 text-xs">
                          {search || filters.length ? "Try a different search or clear filters." : "Create your first record."}
                        </p>
                      </div>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {!loading && !error && pagination && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 dark:border-slate-800">
            <p className="text-xs text-slate-400">
              {pagination.total ? (pagination.page - 1) * pagination.limit + 1 : 0}–{Math.min(pagination.page * pagination.limit, pagination.total)} of {pagination.total} records · Page {pagination.page} of {pagination.pages}
            </p>
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                disabled={busy || !onPageChange || pagination.page <= 1}
                onClick={() => { if (!mutationRef.current) onPageChange?.(pagination.page - 1); }}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800"
                aria-label="Previous page"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              {pageWindow(pagination.page, maxReachablePage(pagination.pages, pagination.limit)).map(p => {
                return (
                  <button
                    key={p}
                    type="button"
                    disabled={busy || !onPageChange || p === pagination.page}
                    aria-current={p === pagination.page ? "page" : undefined}
                    onClick={() => { if (!mutationRef.current) onPageChange?.(p); }}
                    className={`flex h-7 w-7 items-center justify-center rounded-lg text-xs font-semibold transition ${
                      p === pagination.page
                        ? "bg-[#426b1d] text-white shadow-[0_2px_6px_rgba(66,107,29,0.35)]"
                        : "border border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                    }`}
                  >
                    {p}
                  </button>
                );
              })}
              <button
                type="button"
                disabled={busy || !onPageChange || pagination.page >= maxReachablePage(pagination.pages, pagination.limit)}
                onClick={() => { if (!mutationRef.current) onPageChange?.(pagination.page + 1); }}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800"
                aria-label="Next page"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
            {pagination.pages > maxReachablePage(pagination.pages, pagination.limit) && <p className="w-full text-xs text-slate-500">Page limit reached for this dataset. Narrow the search or filters to reach more records.</p>}
          </div>
        )}

        {onPageSizeChange && <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-4 py-3 dark:border-slate-800"><label className="flex items-center gap-2 text-xs">Rows per page
          <select className="input-base" disabled={busy} value={pageSize} onChange={e => { if (!mutationRef.current) onPageSizeChange(Number(e.target.value)); }}>
            {PAGE_SIZES.map(size=><option key={size} value={size}>{size}</option>)}
          </select></label></div>}
        {!loading && !error && !pagination && rows.length > 0 && <p className="border-t px-4 py-3 text-xs text-slate-500">{rows.length} records</p>}
      </div>
    </div>
  );
}
