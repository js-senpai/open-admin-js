"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, Loader2, Pencil, Save, Trash2, X, Zap } from "lucide-react";
import { AppShell } from "../../../../components/app-shell";
import { useResourceAccess } from "../../../../components/resource-access-context";
import { buildFormPayload, normalizeValue } from "../../../../lib/resource-form-payload";
import { api, type ResourceMeta } from "../../../../lib/api";

// ──────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────

function formatValue(value: unknown, type?: string): string {
  if (value == null || value === "") return "—";
  if (type === "datetime" || type === "date") return new Date(String(value)).toLocaleString();
  if (type === "boolean") return value ? "Yes" : "No";
  if (type === "json" || typeof value === "object") return JSON.stringify(value, null, 2);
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

// ──────────────────────────────────────────────
// Quick-edit row
// ──────────────────────────────────────────────

type QuickEditRowProps = {
  fieldName: string;
  field: ResourceMeta["fields"][string];
  value: unknown;
  onSave: (name: string, newValue: unknown) => Promise<void>;
  allowed: boolean;
  busy: boolean;
};

function QuickEditRow({ fieldName, field, value, onSave, allowed, busy }: QuickEditRowProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);

  const canEdit = allowed && field.edit !== false && !field.sensitive && ["text","textarea","richtext","markdown","email","url","slug","number","money","decimal","boolean","select","badge","color"].includes(field.type);
  const savingRef = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const focusBack = useRef(false);
  const [issue, setIssue] = useState<string | null>(null);
  const issueId = useId();
  function closeEdit() { focusBack.current = true; setEditing(false); setIssue(null); }
  useEffect(() => { if (!editing && !busy && focusBack.current) { focusBack.current = false; trigger.current?.focus(); } }, [editing,busy]);
  useEffect(()=>{ if (!canEdit) { setEditing(false); setIssue(null); } },[canEdit]);

  function startEdit() {
    if (!canEdit || busy) return;
    setIssue(null);
    setDraft(normalizeValue(value, field.type));
    setEditing(true);
  }

  async function commitEdit() {
    if (savingRef.current || !canEdit || busy) return;
    const result = buildFormPayload({[fieldName]:field},"edit",{[fieldName]:draft},{[fieldName]:value});
    if (result.errors[fieldName]?.length) { setIssue(result.errors[fieldName]!.join(", ")); return; }
    if (!Object.hasOwn(result.payload,fieldName)) { closeEdit(); return; }
    savingRef.current = true;
    setSaving(true);
    setIssue(null);
    try { await onSave(fieldName,result.payload[fieldName]); closeEdit(); }
    catch { setIssue("Save failed. Review the record before retrying."); }
    finally { savingRef.current = false; setSaving(false); }
  }

  const displayValue = formatValue(value, field.type);
  const isStatus = field.type === "badge" || fieldName === "status";

  return (
    <div className="group flex flex-col items-start gap-2 sm:flex-row sm:gap-4 rounded-xl px-4 py-3.5 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50">
      <dt className="w-full sm:w-40 shrink-0 break-words text-sm font-medium text-slate-500 dark:text-slate-400">{field.label ?? fieldName}</dt>
      <dd className="flex w-full min-w-0 flex-1 items-start gap-2">
        {editing && canEdit ? (
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2" onKeyDown={e=>{if(e.key==="Escape"&&!savingRef.current){e.preventDefault();closeEdit();}}}>
            {field.type === "boolean" ? (
              <select
                aria-label={"Edit " + (field.label ?? fieldName)}
                aria-invalid={Boolean(issue)}
                aria-describedby={issue ? issueId : undefined}
                disabled={saving || busy}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                className="input-base flex-1"
                autoFocus
              >
                <option value="">— select —</option>
                <option value="true">True</option>
                <option value="false">False</option>
              </select>
            ) : (field.type === "select" || field.type === "badge") && field.options?.length ? (
              <select
                aria-label={"Edit " + (field.label ?? fieldName)}
                aria-invalid={Boolean(issue)}
                aria-describedby={issue ? issueId : undefined}
                disabled={saving || busy}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                className="input-base flex-1"
                autoFocus
              >
                <option value="">— select —</option>
                {(field.options ?? []).map((opt) => (
                  <option key={opt}>{opt}</option>
                ))}
              </select>
            ) : field.type === "textarea" || field.type === "richtext" || field.type === "markdown" ? (
              <textarea
                aria-label={"Edit " + (field.label ?? fieldName)}
                aria-invalid={Boolean(issue)}
                aria-describedby={issue ? issueId : undefined}
                disabled={saving || busy}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                className="input-base min-h-20 flex-1 resize-y font-mono text-xs"
                autoFocus
              />
            ) : (
              <input
                aria-label={"Edit " + (field.label ?? fieldName)}
                aria-invalid={Boolean(issue)}
                aria-describedby={issue ? issueId : undefined}
                disabled={saving || busy}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                type={field.type === "number" || field.type === "money" ? "number" : field.type === "email" ? "email" : "text"}
                step={field.type === "number" || field.type === "money" ? "any" : undefined}
                className="input-base min-w-0 flex-1"
                autoFocus
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void commitEdit(); } }}
              />
            )}
            <button
              type="button"
              onClick={() => void commitEdit()}
              disabled={saving || busy}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#2454ff] text-white disabled:opacity-60"
              aria-label="Save"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              disabled={saving || busy}
              onClick={closeEdit}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100 dark:border-slate-700"
              aria-label="Cancel"
            >
              <X className="h-3.5 w-3.5" />
            </button>
            {issue && <p id={issueId} role="alert" className="w-full text-xs text-red-600">{issue}</p>}
          </div>
        ) : (
          <>
            {isStatus && typeof value === "string" && value ? (
              <span className={statusBadgeClass(displayValue)}>{displayValue}</span>
            ) : field.type === "json" || typeof value === "object" ? (
              <pre className="flex-1 overflow-x-auto rounded-lg bg-slate-50 px-2 py-1.5 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                {displayValue}
              </pre>
            ) : (
              <span className="flex-1 break-words text-sm text-slate-800 dark:text-slate-200">{displayValue}</span>
            )}
            {canEdit && (
              <button
                type="button"
                ref={trigger}
                disabled={busy}
                onClick={startEdit}
                className="ml-auto shrink-0 rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-[#426b1d] dark:hover:bg-slate-700"
                aria-label={`Edit ${field.label ?? fieldName}`}
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}
          </>
        )}
      </dd>
    </div>
  );
}

// ──────────────────────────────────────────────
// Detail page
// ──────────────────────────────────────────────

function DetailContent({resourceName,id}:{resourceName:string;id:string}) {
  const router = useRouter();

  const [metadata, setResource] = useState<ResourceMeta | null>(null);
  const {resource} = useResourceAccess(metadata);
  const mutation = useRef(false);
  const live = useRef(true);
  const [retry, setRetry] = useState(0);
  const [record, setRecord] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [plainToken, setPlainToken] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    live.current = true;
    const controller = new AbortController();
    setResource(null); setRecord(null); setError(null);
    async function load() {
      try {
        const all = await api<ResourceMeta[]>("/admin/resources",{signal:controller.signal});
        if(controller.signal.aborted) return;
        const match = all.find((item) => item.name === resourceName) ?? null;
        if (!match) { setError("Resource not found or no access granted."); return; }
        setResource(match);
        const currentRecord = await api<Record<string, unknown>>("/admin/resources/"+encodeURIComponent(resourceName)+"/"+encodeURIComponent(id),{signal:controller.signal});
        if(controller.signal.aborted) return;
        setRecord(currentRecord);
        if (typeof window !== "undefined") {
          const key = `openadminjs.plainToken.${id}`;
          const maybeToken = window.sessionStorage.getItem(key);
          if (maybeToken) { setPlainToken(maybeToken); window.sessionStorage.removeItem(key); }
        }
      } catch (loadError) {
        if (!controller.signal.aborted) setError(loadError instanceof Error ? loadError.message : "Failed to load record");
      }
    }
    void load();
    return ()=>{live.current=false;controller.abort();};
  }, [resourceName, id, retry]);

  async function removeRecord() {
    if (!record || !resource?.permissions.delete || mutation.current || !window.confirm("Delete this record? This action cannot be undone.")) return;
    mutation.current = true;
    setBusyAction("delete");
    try {
      await api("/admin/resources/"+encodeURIComponent(resourceName)+"/"+encodeURIComponent(id), { method: "DELETE" });
      if (!live.current) return;
      router.push(`/resources/${encodeURIComponent(resourceName)}`);
      router.refresh();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Failed to delete record");
    } finally {
      mutation.current = false;
      setBusyAction(null);
    }
  }

  async function runAction(actionName: string) {
    const config = resource?.actions?.[actionName];
    if (!record || !config || mutation.current || ((config.confirm || config.variant==="destructive") && !window.confirm("Run "+config.label+" on this record?"))) return;
    mutation.current = true;
    setBusyAction(actionName);
    setError(null);
    try {
      const updated = await api<Record<string, unknown>>(
        "/admin/resources/"+encodeURIComponent(resourceName)+"/"+encodeURIComponent(id)+"/actions/"+encodeURIComponent(actionName),
        { method: "POST" }
      );
      if (!live.current) return;
      setRecord(updated);
      setSuccessMsg(`Action "${actionName}" completed.`);
      router.refresh();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Failed to run action");
    } finally {
      mutation.current = false;
      setBusyAction(null);
    }
  }

  async function quickSave(fieldName: string, newValue: unknown) {
    if (!record || !resource?.permissions.update || resource.fields[fieldName]?.edit === false || mutation.current) throw Error("Update unavailable");
    mutation.current = true;
    setBusyAction("edit");
    setError(null);
    try {
      const updated = await api<Record<string, unknown>>(
        "/admin/resources/"+encodeURIComponent(resourceName)+"/"+encodeURIComponent(id),
        { method: "PATCH", body: JSON.stringify({ [fieldName]: newValue }) }
      );
      if (!live.current) return;
      setRecord(updated);
      setSuccessMsg(`"${resource?.fields[fieldName]?.label ?? fieldName}" updated.`);
      router.refresh();
    } catch (saveError) {
      throw saveError;
    } finally { mutation.current = false; setBusyAction(null); }
  }

  const displayFields = resource
    ? Object.entries(resource.fields).filter(
        ([, f]) => !["hidden","password"].includes(f.type) && !f.sensitive
      )
    : [];

  const configuredTitle = resource?.titleField ?? "id";
  const titleMeta=resource?.fields[configuredTitle];
  const titleField=titleMeta && !titleMeta.sensitive && !["password","hidden"].includes(titleMeta.type)?configuredTitle:"id";
  const title = record ? String(record[titleField] ?? record.id ?? id) : id;

  return (
    <>
      <div className="mx-auto min-w-0 max-w-3xl space-y-5 animate-in">
        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between stagger-1">
          <div className="flex items-center gap-3">
            <Link
              href={`/resources/${encodeURIComponent(resourceName)}`}
              className="btn-ghost flex h-9 w-9 items-center justify-center p-0"
              aria-label="Back"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-[#0ea5a4]">
                {resource?.label ?? "Resource"}
              </p>
              <h1 className="break-all text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {title}
              </h1>
              <p className="mt-0.5 break-all font-mono text-[11px] text-slate-400">id: {id}</p>
            </div>
          </div>

          {/* Actions bar */}
          <div className="flex flex-wrap items-center gap-2">
            {record && resource?.actions
              ? Object.entries(resource.actions).map(([actionName, config]) => (
                  <button
                    key={actionName}
                    type="button"
                    onClick={() => void runAction(actionName)}
                    disabled={Boolean(busyAction)}
                    className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-[#2454ff] hover:text-[#2454ff] disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                  >
                    {busyAction === actionName
                      ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      : <Zap className="h-3.5 w-3.5" />}
                    {config.label}
                  </button>
                ))
              : null}
            {record && resource?.permissions.update ? (
              <Link
                href={`/resources/${encodeURIComponent(resourceName)}/${encodeURIComponent(id)}/edit`}
                className="btn-primary"
              >
                <Pencil className="h-4 w-4" />
                Edit
              </Link>
            ) : null}
            {record && resource?.permissions.delete ? (
              <button
                type="button"
                onClick={() => void removeRecord()}
                disabled={Boolean(busyAction)}
                className="flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-100 disabled:opacity-60 dark:border-red-900 dark:bg-red-900/20 dark:text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
            ) : null}
          </div>
        </div>

        {/* Alerts */}
        {error && (
          <div role="alert" className="flex items-center gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600 fade-in dark:bg-red-900/20 dark:text-red-400">
            <div className="h-1.5 w-1.5 shrink-0 rounded-full bg-red-500" />
            {error}
            {!record && <button type="button" className="btn-ghost" onClick={()=>setRetry(n=>n+1)}>Retry</button>}
          </div>
        )}
        {successMsg && (
          <div role="status" className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700 fade-in dark:bg-emerald-900/20 dark:text-emerald-400">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {successMsg}
          </div>
        )}

        {/* One-time plain token */}
        {plainToken && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-900/20">
            <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">
              Copy this token now — it will not be shown again.
            </p>
            <code className="mt-2 block overflow-auto rounded-lg bg-white p-3 font-mono text-xs text-amber-900 dark:bg-slate-900 dark:text-amber-200">
              {plainToken}
            </code>
          </div>
        )}

        {/* Field values card */}
        <div className="card stagger-2 overflow-hidden dark:border-slate-700 dark:bg-slate-900">
          {record && resource ? (
            <dl>
              {displayFields.map(([name, field], idx) => (
                <div
                  key={name}
                  className={idx > 0 ? "border-t border-slate-100 dark:border-slate-800" : ""}
                >
                  <QuickEditRow
                    fieldName={name}
                    field={field}
                    value={record[name]}
                    onSave={quickSave}
                    allowed={Boolean(resource.permissions.update)}
                    busy={Boolean(busyAction)}
                  />
                </div>
              ))}
            </dl>
          ) : error ? null : (
            <div role="status" aria-label="Loading record" className="space-y-3 p-5">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="flex gap-4">
                  <div className="skeleton h-4 w-32" />
                  <div className="skeleton h-4 flex-1" />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Quick-edit hint */}
        {resource?.permissions.update && record && (
          <p className="text-center text-xs text-slate-400">
            Use the <Pencil className="inline h-3 w-3" /> button to edit supported fields inline.
          </p>
        )}
      </div>

    </>
  );
}

export default function DetailPage() {
  const params=useParams<{resource:string;id:string}>();
  const resourceName=String(params.resource??""),id=String(params.id??"");
  return <AppShell><DetailContent key={JSON.stringify([resourceName,id])} resourceName={resourceName} id={id}/></AppShell>;
}
