type Field = { type: string; filterable?: boolean; sensitive?: boolean; list?: boolean; options?: readonly string[] };
type Fields = Record<string, Field>;
export type FilterOperator = "eq" | "ne" | "contains" | "gt" | "gte" | "lt" | "lte";
export type ResourceFilter = { field: string; op: FilterOperator; value: string };
export const FILTER_LIMIT = 8;
export const PAGE_SIZES = [20, 50, 100] as const;
const strings = new Set(["text","textarea","email","url","slug","markdown","code","richtext","badge","select","color"]);
const numbers = new Set(["number","money","decimal"]);
const dates = new Set(["date","datetime"]);
const identifiers = new Set(["id","relation","image","file"]);
const namePattern = /^[A-Za-z_][A-Za-z0-9_]{0,119}$/;
export const operatorLabels: Record<FilterOperator, string> = {
  eq: "Equals", ne: "Not equal", contains: "Contains", gt: "Greater than",
  gte: "At least", lt: "Less than", lte: "At most"
};
export function filterOperators(field: Field): FilterOperator[] {
  if (numbers.has(field.type) || dates.has(field.type)) return ["eq","ne","gt","gte","lt","lte"];
  if (strings.has(field.type)) return field.options?.length ? ["eq","ne"] : ["eq","ne","contains"];
  if (field.type === "boolean" || identifiers.has(field.type)) return ["eq","ne"];
  return [];
}
export function filterableFields<T extends Field>(fields: Record<string,T>): [string,T][] {
  return Object.entries(fields).filter(([name, field]) => namePattern.test(name) && field.filterable === true && field.list !== false && !field.sensitive && filterOperators(field).length > 0);
}
function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d))?$/.test(value)) return false;
  const day = new Date(value.slice(0,10) + "T00:00:00.000Z");
  return Number.isFinite(day.getTime()) && day.toISOString().slice(0,10) === value.slice(0,10) && Number.isFinite(new Date(value).getTime());
}
function filterKey(filter: ResourceFilter): string { return "filter[" + filter.field + "][" + filter.op + "]"; }
export function validateFilters(fields: Fields, filters: readonly ResourceFilter[]): string | null {
  if (filters.length > FILTER_LIMIT) return "Use at most eight filters.";
  const allowed = new Map(filterableFields(fields));
  const seen = new Set<string>();
  const query = new URLSearchParams();
  for (const filter of filters) {
    const field = allowed.get(filter.field);
    if (!field || !filterOperators(field).includes(filter.op)) return "Filter field or operator is not available.";
    const key = filterKey(filter);
    if (seen.has(key)) return "This field and operator are already applied.";
    seen.add(key);
    const value = filter.value;
    if (typeof value !== "string" || !value.trim() || value.length > 256 || value.includes("\0")) return "Enter a value of 1–256 characters.";
    if (numbers.has(field.type)) {
      const n = Number(value);
      if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) || !Number.isFinite(n) || (field.type !== "decimal" && Math.abs(n) > Number.MAX_SAFE_INTEGER)) return "Enter a valid number.";
    } else if (dates.has(field.type) && !validDate(value)) return "Enter an ISO date or timestamp with timezone.";
    else if (field.type === "boolean" && value !== "true" && value !== "false") return "Select Yes or No.";
    else if (field.options?.length && !field.options.includes(value)) return "Select an available option.";
    query.set(key,value);
  }
  return query.toString().length > 6000 ? "Combined filters are too long." : null;
}
export function appendFilters(params: URLSearchParams, fields: Fields, filters: readonly ResourceFilter[]): void {
  const issue = validateFilters(fields,filters);
  if (issue) throw new Error(issue);
  for (const filter of filters) params.set(filterKey(filter),filter.value);
}
export function validPageSize(size: number): boolean { return PAGE_SIZES.some(value => value === size); }
export function maxReachablePage(pages: number, limit: number): number {
  if (!Number.isSafeInteger(pages) || pages < 1 || !Number.isSafeInteger(limit) || limit < 1) return 1;
  return Math.min(pages, Math.floor(1_000_000 / limit) + 1);
}
export function pageWindow(page: number, pages: number): number[] {
  const count = Math.min(5, Math.max(1,pages));
  const start = Math.max(1, Math.min(page-2,pages-count+1));
  return Array.from({length:count},(_,index)=>start+index);
}
