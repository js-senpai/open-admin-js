export const ACTION_LIMIT = 100;
type Row = Record<string, unknown>;
type Page = {page:number;limit:number;total:number;pages:number};
export type BulkResult = {ok:number;failures:{id:string;message:string}[]};

export function pageRecordIds(rows: readonly Row[]): string[] {
  const counts = new Map<string,number>();
  for (const row of rows) {
    const id = row.id;
    if (typeof id === "string" && id.trim() && id.length <= 1024) counts.set(id,(counts.get(id) ?? 0)+1);
  }
  return [...counts].filter(([,count])=>count===1).map(([id])=>id).slice(0,ACTION_LIMIT);
}
export function parseBulkResult(ids: readonly string[], raw: unknown): BulkResult {
  if (!raw || typeof raw !== "object" || !ids.length || ids.length>ACTION_LIMIT || new Set(ids).size!==ids.length) throw Error("Invalid bulk response");
  const value = raw as {ok?:unknown;failures?:unknown};
  if (typeof value.ok !== "number" || !Number.isSafeInteger(value.ok) || value.ok<0 || !Array.isArray(value.failures) || value.ok+value.failures.length!==ids.length) throw Error("Invalid bulk response");
  const allowed = new Set(ids);
  const failures: BulkResult["failures"] = [];
  for (const item of value.failures) {
    if (!item || typeof item.id !== "string" || !allowed.delete(item.id) || typeof item.message !== "string") throw Error("Invalid bulk response");
    failures.push({id:item.id,message:item.message.slice(0,256)});
  }
  return {ok:value.ok,failures};
}
export function canonicalReorder(rows: readonly Row[], page: Page | undefined): {ids:string[];baseIndex:number} | null {
  if (!page || ![page.page,page.limit,page.total,page.pages].every(Number.isSafeInteger) || page.page<1 || page.limit<1 || page.limit>ACTION_LIMIT || page.total<1 || page.pages!==Math.ceil(page.total/page.limit) || page.page>page.pages) return null;
  const baseIndex = (page.page-1)*page.limit;
  if (baseIndex>1_000_000 || rows.length<2 || rows.length!==Math.min(page.limit,page.total-baseIndex)) return null;
  const ids = pageRecordIds(rows);
  if (ids.length!==rows.length || !rows.every((row,i)=>row.order===baseIndex+i)) return null;
  return {ids,baseIndex};
}
export function moveRecord(ids: readonly string[], fromId:string, toId:string): string[] | null {
  const from=ids.indexOf(fromId),to=ids.indexOf(toId);
  if (from<0 || to<0 || from===to || new Set(ids).size!==ids.length) return null;
  const result=[...ids];
  const [id]=result.splice(from,1);
  if (id===undefined) return null;
  result.splice(to,0,id);
  return result;
}
