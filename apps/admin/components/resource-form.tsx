"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ChevronDown, Loader2, Save, Search, X } from "lucide-react";
import { api, type ResourceMeta } from "../lib/api";
import { buildFormPayload, editableFields, normalizeValue } from "../lib/resource-form-payload";

type Props = {
  resource: ResourceMeta;
  mode: "create" | "edit";
  recordId?: string;
  initialData?: Record<string, unknown> | null;
};

// ──────────────────────────────────────────────
// Relation picker component
// ──────────────────────────────────────────────

type RelationPickerProps = {
  field: ResourceMeta["fields"][string];
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  controlId: string;
  errorId?: string;
};

function RelationPicker({ field, value, onChange, disabled, controlId, errorId }: RelationPickerProps) {
  const relatedResource = field.resource;
  const displayField = field.displayField ?? "name";
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [options, setOptions] = useState<Array<{ id: string; label: string }>>([]);
  const [loading, setLoading] = useState(false);
  const [selectedLabel, setSelectedLabel] = useState<string>("");
  const containerRef = useRef<HTMLDivElement>(null);

  // Load initial label for the current value
  useEffect(() => {
    if (!value || !relatedResource) return;
    api<Record<string, unknown>>(`/admin/resources/${relatedResource}/${value}`)
      .then((rec) => setSelectedLabel(String(rec[displayField] ?? rec.name ?? rec.title ?? value)))
      .catch(() => setSelectedLabel(value));
  }, [value, relatedResource, displayField]);

  // Load options when popover opens or search changes
  useEffect(() => {
    if (!open || !relatedResource) return;
    setLoading(true);
    const q = search ? `?search=${encodeURIComponent(search)}` : "?limit=20";
    api<{ data: Record<string, unknown>[] }>(`/admin/resources/${relatedResource}${q}`)
      .then((res) => {
        setOptions((res.data ?? []).map((row) => ({
          id: String(row.id ?? ""),
          label: String(row[displayField] ?? row.name ?? row.title ?? row.id ?? "")
        })));
      })
      .catch(() => setOptions([]))
      .finally(() => setLoading(false));
  }, [open, search, relatedResource, displayField]);

  // Close on outside click
  useEffect(() => {
    function handle(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false);
    }
    if (open) document.addEventListener("mousedown", handle);
    return () => document.removeEventListener("mousedown", handle);
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        id={controlId}
        aria-invalid={Boolean(errorId)}
        aria-describedby={errorId}
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className="input-base flex items-center justify-between text-left"
      >
        <span className={selectedLabel || value ? "text-slate-900 dark:text-slate-100" : "text-slate-400"}>
          {selectedLabel || value || `Select ${field.label ?? relatedResource}…`}
        </span>
        <div className="flex items-center gap-1">
          {value && (
            <span
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === "Enter" && (onChange(""), setSelectedLabel(""))}
              onClick={(e) => { e.stopPropagation(); onChange(""); setSelectedLabel(""); }}
              className="rounded p-0.5 hover:bg-slate-200"
              aria-label="Clear"
            >
              <X className="h-3 w-3 text-slate-400" />
            </span>
          )}
          <ChevronDown className={`h-4 w-4 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
        </div>
      </button>

      {open && (
        <div className="absolute z-50 mt-1 w-full rounded-xl border border-slate-200 bg-white shadow-[0_8px_24px_rgba(0,0,0,0.12)] dark:border-slate-700 dark:bg-slate-900">
          {/* Search box */}
          <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2 dark:border-slate-800">
            <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <input
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search…"
              className="flex-1 bg-transparent text-sm outline-none placeholder:text-slate-400"
            />
          </div>

          {/* Options */}
          <ul className="max-h-52 overflow-y-auto py-1">
            {loading ? (
              <li className="flex items-center justify-center py-6">
                <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
              </li>
            ) : options.length === 0 ? (
              <li className="px-4 py-3 text-sm text-slate-400">No records found</li>
            ) : (
              options.map((opt) => (
                <li key={opt.id}>
                  <button
                    type="button"
                    onClick={() => { onChange(opt.id); setSelectedLabel(opt.label); setOpen(false); setSearch(""); }}
                    className={`w-full px-4 py-2.5 text-left text-sm transition-colors hover:bg-lime-50 hover:text-[#426b1d] dark:hover:bg-slate-800 ${
                      opt.id === value ? "bg-[#e6f6d4] font-semibold text-[#426b1d] dark:bg-slate-800" : "text-slate-700 dark:text-slate-300"
                    }`}
                  >
                    {opt.label}
                    {opt.id === value && <span className="ml-2 text-[10px] text-slate-400">#{opt.id.slice(-6)}</span>}
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

// ──────────────────────────────────────────────
// Main form
// ──────────────────────────────────────────────

export function ResourceForm({ resource, mode, recordId, initialData }: Props) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [selectedUpload, setSelectedUpload] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [values, setValues] = useState<Record<string, string>>({});

  const fields = editableFields(resource.fields, mode);
  const formId = useId();
  const submittingRef = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const [focusField, setFocusField] = useState<string | null>(null);
  const ready = mode === "create" || Boolean(recordId && initialData);

  useEffect(() => {
    const next: Record<string, string> = {};
    for (const [name, field] of editableFields(resource.fields, mode)) {
      next[name] = normalizeValue(initialData?.[name], field.type);
    }
    setValues(next);
    setError(null);
    setFieldErrors({});
  }, [initialData, resource.fields, mode, recordId]);

  useEffect(() => {
    if (!focusField || submitting) return;
    const target = document.getElementById(formId + "-" + focusField);
    if (target && formRef.current?.contains(target)) target.focus();
    setFocusField(null);
  }, [focusField, submitting, formId]);

  function showValidation(errors: Record<string, string[]>) {
    const visible = Object.fromEntries(fields.filter(([name]) => Object.hasOwn(errors, name)).map(([name]) => [name, errors[name]!]));
    setFieldErrors(visible);
    setError("Please fix the validation errors below.");
    setFocusField(Object.keys(visible)[0] ?? null);
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || submittingRef.current) return;
    setError(null);
    setFieldErrors({});
    const isUpload = resource.name === "files" && mode === "create";
    if (isUpload && !selectedUpload) { setError("Select a file to upload."); return; }
    const result = buildFormPayload(resource.fields, mode, values, initialData);
    if (!isUpload && Object.keys(result.errors).length) { showValidation(result.errors); return; }
    submittingRef.current = true;
    setSubmitting(true);
    try {
      if (resource.name === "files" && mode === "create" && selectedUpload) {
        const contentBase64 = await fileToBase64(selectedUpload);
        const created = await api<Record<string, unknown>>(
          "/admin/resources/files/upload",
          {
            method: "POST",
            body: JSON.stringify({
              filename: selectedUpload.name,
              mimeType: selectedUpload.type || "application/octet-stream",
              contentBase64
            })
          }
        );
        router.push(`/resources/${resource.name}/${String(created.id ?? "")}`);
        router.refresh();
        return;
      }
      const payload = result.payload;
      if (mode === "create") {
        const created = await api<Record<string, unknown>>(
          `/admin/resources/${resource.name}`,
          { method: "POST", body: JSON.stringify(payload) }
        );
        if (typeof window !== "undefined" && created.id && typeof created.plainToken === "string") {
          window.sessionStorage.setItem(
            `openadminjs.plainToken.${String(created.id)}`,
            created.plainToken
          );
        }
        router.push(`/resources/${resource.name}/${String(created.id ?? "")}`);
      } else {
        await api(`/admin/resources/${resource.name}/${recordId}`, {
          method: "PATCH",
          body: JSON.stringify(payload)
        });
        router.push(`/resources/${resource.name}/${recordId}`);
      }
      router.refresh();
    } catch (submitError) {
      if (submitError instanceof Error) {
        const issues = (submitError as Error & { fieldErrors?: Record<string, string[]> }).fieldErrors;
        if (issues && Object.keys(issues).length) {
          showValidation(issues);
          return;
        }
        setError(submitError.message);
      } else {
        setError("Failed to save record");
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} aria-busy={submitting} className="mx-auto max-w-2xl space-y-6 animate-in">
      {/* Header */}
      <div className="flex items-center gap-3 stagger-1">
        <Link
          href={`/resources/${resource.name}`}
          className="btn-ghost flex h-9 w-9 items-center justify-center p-0"
          aria-label="Back"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#426b1d]">
            {mode === "create" ? "New record" : "Edit record"}
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {mode === "create" ? "Create" : "Edit"} {resource.label}
          </h1>
        </div>
      </div>

      {/* Fields card */}
      <div className="card stagger-2 p-6 space-y-5 dark:border-slate-700 dark:bg-slate-900">
        {resource.name === "files" && mode === "create" && (
          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Upload file</span>
            <input
              type="file"
              onChange={(e) => setSelectedUpload(e.target.files?.[0] ?? null)}
              className="input-base"
              disabled={submitting}
            />
            {selectedUpload && (
              <p className="text-xs text-slate-500">
                {selectedUpload.name} · {(selectedUpload.size / 1024).toFixed(1)} KB
              </p>
            )}
          </label>
        )}
        {fields.map(([name, field]) => {
          const errs = fieldErrors[name];
          const controlId = formId + "-" + name;
          const errorId = errs?.length ? controlId + "-error" : undefined;
          const controlProps = { id: controlId, "aria-invalid": Boolean(errorId), "aria-describedby": errorId, "aria-required": Boolean(field.required), disabled: submitting || !ready };
          return (
            <div key={name} className="block space-y-1.5">
              <label htmlFor={controlId} className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                {field.label ?? name}
                {field.required && <span className="ml-1 text-red-500">*</span>}
              </label>

              {field.type === "relation" ? (
                <RelationPicker
                  field={field}
                  value={values[name] ?? ""}
                  onChange={(id) => setValues((cur) => ({ ...cur, [name]: id }))}
                  disabled={submitting || !ready}
                  controlId={controlId}
                  errorId={errorId}
                />
              ) : field.type === "select" || field.type === "badge" ? (
                <select
                  value={values[name] ?? ""}
                  onChange={(e) => setValues((cur) => ({ ...cur, [name]: e.target.value }))}
                  className="input-base"
                  {...controlProps}
                >
                  <option value="">— select —</option>
                  {(field.options ?? []).map((option) => (
                    <option key={option}>{option}</option>
                  ))}
                </select>
              ) : field.type === "boolean" ? (
                <select
                  value={values[name] ?? ""}
                  onChange={(e) => setValues((cur) => ({ ...cur, [name]: e.target.value }))}
                  className="input-base"
                  {...controlProps}
                >
                  <option value="">— select —</option>
                  <option value="true">True</option>
                  <option value="false">False</option>
                </select>
              ) : field.type === "textarea" || field.type === "richtext" || field.type === "markdown" || field.type === "json" ? (
                <textarea
                  value={values[name] ?? ""}
                  onChange={(e) => setValues((cur) => ({ ...cur, [name]: e.target.value }))}
                  className="input-base min-h-32 resize-y font-mono text-xs"
                  spellCheck={field.type !== "json"}
                  {...controlProps}
                />
              ) : (
                <input
                  value={values[name] ?? ""}
                  onChange={(e) => setValues((cur) => ({ ...cur, [name]: e.target.value }))}
                  type={
                    field.type === "password" ? "password" :
                    field.type === "email" ? "email" :
                    field.type === "number" || field.type === "money" ? "number" :
                    "text"
                  }
                  step={field.type === "number" || field.type === "money" ? "any" : undefined}
                  className="input-base"
                  {...controlProps}
                />
              )}

              {errs && errs.length > 0 && (
                <p id={errorId} className="text-xs text-red-500">{errs.join(", ")}</p>
              )}
            </div>
          );
        })}

        {error && (
          <div role="alert" className="flex items-center gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600 fade-in">
            <div className="h-1.5 w-1.5 shrink-0 rounded-full bg-red-500" />
            {error}
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="flex items-center justify-between stagger-3">
        <Link href={`/resources/${resource.name}`} className="btn-ghost">
          Cancel
        </Link>
        <button type="submit" disabled={submitting || !ready} className="btn-primary">
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {submitting ? "Saving..." : "Save changes"}
        </button>
      </div>
    </form>
  );
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const value = typeof reader.result === "string" ? reader.result : "";
      const base64 = value.includes(",") ? value.split(",")[1] ?? "" : value;
      resolve(base64);
    };
    reader.onerror = () => reject(reader.error ?? new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });
}
