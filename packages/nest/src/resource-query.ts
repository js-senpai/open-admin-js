import { BadRequestException } from "@nestjs/common";
import type { ResourceConfig, ResourceField } from "@openadminjs/core";
import { canReadField, type UserContext } from "./resource-policy.js";

export const RESOURCE_QUERY_LIMITS = Object.freeze({search:256, filters:32, value:1024, inItems:100, inLength:8192, sort:128, offset:1_000_000});
const identifier = /^[A-Za-z_][A-Za-z0-9_]*$/;
const numberSyntax = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const filterTypes = new Set(["id","text","textarea","email","url","slug","markdown","code","richtext","badge","select","color","relation","image","file","number","money","decimal","boolean","date","datetime"]);
const compareTypes = new Set(["text","textarea","email","url","slug","markdown","code","richtext","badge","select","color","number","money","decimal","date","datetime"]);
const sortTypes = new Set([...filterTypes]);
function invalid(code: string, message: string): never {
  throw new BadRequestException({message, code});
}
function postgresMode() {
  return /^(postgres|postgresql):/.test(process.env.DATABASE_URL ?? "postgresql:") ? {mode:"insensitive"} : {};
}
export function normalizeResourceSearch(raw: unknown): string {
  if (typeof raw !== "string" || raw.length > RESOURCE_QUERY_LIMITS.search || /\x00/.test(raw)) invalid("SEARCH_INVALID","Invalid search");
  return raw.trim();
}
export function parsePaginationInteger(raw: unknown, fallback: number): number {
  if (raw === undefined) return fallback;
  if (typeof raw !== "number" && (typeof raw !== "string" || !/^\d{1,16}$/.test(raw))) invalid("PAGINATION_INVALID","Invalid pagination");
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1) invalid("PAGINATION_INVALID","Invalid pagination");
  return value;
}
export function isStringFilterField(field: ResourceField): boolean {
  return ["text","textarea","email","url","slug","markdown","code","richtext","badge","select","color"].includes(field.type);
}
export function searchableResourceFields(resource: ResourceConfig, user: UserContext): string[] {
  return Object.entries(resource.fields).filter(([name,field]) => field.searchable && isStringFilterField(field) && canReadField(resource,name,user)).map(([name])=>name);
}
export function buildWhere(resource: ResourceConfig, query: Record<string, unknown>, user: UserContext) {
  const clauses: Record<string, unknown>[] = [];
  const search = query.search === undefined ? "" : normalizeResourceSearch(query.search);
  if (search) clauses.push({OR:searchableResourceFields(resource,user).map(name=>({[name]:{contains:search,...postgresMode()}}))});
  let count = 0;
  for (const [key,value] of Object.entries(query)) {
    if (key !== "filter" && !key.startsWith("filter[")) continue;
    if (++count > RESOURCE_QUERY_LIMITS.filters) invalid("FILTER_LIMIT","Too many filters");
    const match = /^filter\[([A-Za-z_][A-Za-z0-9_]*)\](?:\[([A-Za-z_][A-Za-z0-9_]*)\])?$/.exec(key);
    if (!match || key.length > 256) invalid("FILTER_INVALID","Invalid filter syntax");
    clauses.push(buildOperatorClause(resource,match[1]!,match[2]??"eq",value,user)!);
  }
  return clauses.length ? {AND:clauses} : undefined;
}
function scalarString(raw: unknown): string {
  if (typeof raw !== "string" && typeof raw !== "boolean" && (typeof raw !== "number" || !Number.isFinite(raw))) invalid("FILTER_VALUE_INVALID","Invalid filter value");
  const value = String(raw);
  if (value.length > RESOURCE_QUERY_LIMITS.value || /\x00/.test(value)) invalid("FILTER_VALUE_INVALID","Invalid filter value");
  return value;
}
function listValues(raw: unknown): string[] {
  let values: unknown[];
  if (Array.isArray(raw)) values = raw;
  else {
    if (typeof raw !== "string" || raw.length > RESOURCE_QUERY_LIMITS.inLength) invalid("FILTER_VALUE_INVALID","Invalid filter list");
    values = raw.split(",").map(value=>value.trim());
  }
  if (!values.length || values.length > RESOURCE_QUERY_LIMITS.inItems) invalid("FILTER_LIMIT","Invalid filter list size");
  const result = values.map(scalarString);
  if (result.some(value=>!value.trim()) || result.reduce((sum,value)=>sum+value.length,0)>RESOURCE_QUERY_LIMITS.inLength) invalid("FILTER_VALUE_INVALID","Invalid filter list value");
  return result;
}
export function buildOperatorClause(resource: ResourceConfig, fieldName: string, op: string, raw: unknown, user: UserContext): Record<string, unknown> | null {
  const field = Object.hasOwn(resource.fields,fieldName) ? resource.fields[fieldName] : undefined;
  if (!identifier.test(fieldName) || !field?.filterable || !canReadField(resource,fieldName,user) || !filterTypes.has(field.type)) invalid("FILTER_NOT_ALLOWED","Field is not filterable");
  if (op === "in") return {[fieldName]:{in:listValues(raw).map(value=>coerceFilterScalar(field,value))}};
  const str = scalarString(raw);
  switch (op) {
    case "eq": return {[fieldName]:coerceFilterScalar(field,str)};
    case "ne": return {[fieldName]:{not:coerceFilterScalar(field,str)}};
    case "gt": case "gte": case "lt": case "lte":
      return {[fieldName]:{[op]:coerceFilterComparable(field,str)}};
    case "contains":
      if (!isStringFilterField(field)) invalid("FILTER_OP_INVALID","Operator requires a string-like field");
      return {[fieldName]:{contains:str,...postgresMode()}};
    default: return invalid("FILTER_OP_UNKNOWN","Unknown filter operator");
  }
}
function dateValue(value: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d))?$/.exec(value);
  if (!match) invalid("FILTER_VALUE_INVALID","Invalid ISO date for filter");
  const day = new Date(value.slice(0,10)+"T00:00:00.000Z");
  const date = new Date(value);
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0,10)!==value.slice(0,10) || !Number.isFinite(date.getTime())) invalid("FILTER_VALUE_INVALID","Invalid ISO date for filter");
  return date;
}
export function coerceFilterScalar(field: ResourceField, value: string): string | number | boolean | Date {
  if (!filterTypes.has(field.type)) invalid("FILTER_NOT_ALLOWED","Unsupported filter field");
  scalarString(value);
  if (["number","money","decimal"].includes(field.type)) {
    const n = Number(value);
    if (!numberSyntax.test(value) || !Number.isFinite(n) || (field.type!=="decimal" && Math.abs(n)>Number.MAX_SAFE_INTEGER)) invalid("FILTER_VALUE_INVALID","Invalid number for filter");
    return field.type==="decimal" ? value : n;
  }
  if (field.type === "boolean") {
    if (!["true","false","1","0"].includes(value)) invalid("FILTER_VALUE_INVALID","Invalid boolean for filter");
    return value==="true" || value==="1";
  }
  if (field.type==="date" || field.type==="datetime") return dateValue(value);
  return value;
}
export function coerceFilterComparable(field: ResourceField, value: string): Date | number | string | boolean {
  if (!compareTypes.has(field.type)) invalid("FILTER_OP_INVALID","Field does not support comparisons");
  return coerceFilterScalar(field,value);
}
export function buildOrderBy(resource: ResourceConfig, sort: string, user: UserContext) {
  if (typeof sort !== "string" || sort.length > RESOURCE_QUERY_LIMITS.sort || !/^[A-Za-z_][A-Za-z0-9_]*(?::(?:asc|desc))?$/.test(sort)) invalid("SORT_INVALID","Invalid sort");
  const [field,dirRaw] = sort.split(":");
  const direction = dirRaw==="asc" ? "asc" : "desc";
  const allowed=(name: string)=>Object.hasOwn(resource.fields,name) && resource.fields[name]?.sortable && sortTypes.has(resource.fields[name]!.type) && canReadField(resource,name,user);
  if (field && allowed(field)) return {[field]:direction};
  if (allowed("createdAt")) return {createdAt:direction};
  return undefined;
}
