"use client";

import React, { useState } from "react";
import { Filter, X } from "lucide-react";
import type { ResourceMeta } from "../lib/api";
import { FILTER_LIMIT, filterableFields, filterOperators, operatorLabels, validateFilters, type FilterOperator, type ResourceFilter } from "../lib/resource-list-query";

export function ResourceFilters({ resource, filters, onChange, disabled = false }: {
  resource: ResourceMeta;
  filters: ResourceFilter[];
  onChange: (filters: ResourceFilter[]) => void;
  disabled?: boolean;
}) {
  const entries = filterableFields(resource.fields);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [operator, setOperator] = useState<FilterOperator>("eq");
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const field = entries.find(([key]) => key === name)?.[1];
  if (!entries.length && !filters.length) return null;
  function apply() {
    if (disabled) return;
    const next = [...filters, { field: name, op: operator, value }];
    const issue = validateFilters(resource.fields, next);
    if (issue) { setError(issue); return; }
    onChange(next);
    setValue("");
    setError(null);
  }
  return <section aria-label="Record filters" className="space-y-2">
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" disabled={disabled} aria-expanded={open} onClick={() => setOpen(previous => !previous)} className="btn-ghost inline-flex items-center gap-2">
        <Filter className="h-4 w-4" />Filters
      </button>
      {filters.map((filter, index) => {
        const label = (resource.fields[filter.field]?.label ?? filter.field) + " " + operatorLabels[filter.op] + " " + filter.value;
        return <button key={filter.field + ":" + filter.op} type="button" disabled={disabled}
          aria-label={"Remove " + label} onClick={() => { setError(null); onChange(filters.filter((_,i)=>i!==index)); }}
          className="inline-flex max-w-full items-center gap-1 rounded-full border border-slate-200 px-3 py-1 text-xs dark:border-slate-700">
          <span className="truncate">{label}</span><X className="h-3 w-3 shrink-0" />
        </button>;
      })}
      {filters.length > 0 && <button type="button" disabled={disabled} className="btn-ghost text-xs" onClick={() => { setError(null); onChange([]); }}>Clear filters</button>}
    </div>
    {open && <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-32 flex-1 flex-col gap-1 text-xs">Filter field
          <select className="input-base" disabled={disabled} value={name} onChange={e=>{setName(e.target.value);setOperator("eq");setValue("");setError(null);}}>
            <option value="">Choose a field</option>{entries.map(([key,meta])=><option key={key} value={key}>{meta.label ?? key}</option>)}
          </select>
        </label>
        <label className="flex min-w-32 flex-1 flex-col gap-1 text-xs">Operator
          <select className="input-base" disabled={disabled || !field} value={operator} onChange={e=>{setOperator(e.target.value as FilterOperator);setError(null);}}>
            {(field ? filterOperators(field) : ["eq" as const]).map(op=><option key={op} value={op}>{operatorLabels[op]}</option>)}
          </select>
        </label>
        <label className="flex min-w-40 flex-[2] flex-col gap-1 text-xs">Filter value
          {field?.type === "boolean" || field?.options?.length ? <select className="input-base" disabled={disabled} value={value} onChange={e=>{setValue(e.target.value);setError(null);}}>
            <option value="">Choose a value</option>{field.type === "boolean" ? <><option value="true">Yes</option><option value="false">No</option></> : field.options?.map(option=><option key={option} value={option}>{option}</option>)}
          </select> : <input className="input-base" disabled={disabled || !field} maxLength={256} value={value}
            placeholder={field?.type === "date" || field?.type === "datetime" ? "YYYY-MM-DD or ISO timestamp" : field?.type === "relation" ? "Record ID" : "Value"}
            onChange={e=>{setValue(e.target.value);setError(null);}} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();apply();}}} />}
        </label>
        <button type="button" disabled={disabled || !field || filters.length >= FILTER_LIMIT} className="btn-primary" onClick={apply}>Apply filter</button>
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-red-600">{error}</p>}
    </div>}
  </section>;
}
