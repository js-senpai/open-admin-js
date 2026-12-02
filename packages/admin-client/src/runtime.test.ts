import { describe, expect, it, vi, afterEach } from "vitest";
import { loadColumnOrder,saveColumnOrder,loadDensity,saveDensity } from "./preferences.js";
afterEach(()=>vi.unstubAllGlobals());
function browser() {
  const values=new Map<string,string>();
  vi.stubGlobal("window",{localStorage:{getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v)}});
  return values;
}
describe("resource table preferences",()=>{
  it("works during SSR without window",()=>{
    vi.stubGlobal("window",undefined);
    expect(loadColumnOrder("items",["id","name"])).toEqual(["id","name"]);expect(loadDensity("items")).toBe("comfortable");
    expect(()=>saveColumnOrder("items",["name"])).not.toThrow();expect(()=>saveDensity("items","compact")).not.toThrow();
  });
  it("deduplicates allowed fields, drops stale fields and appends new ones",()=>{
    browser();saveColumnOrder("items",["name","stale","name","id"]);
    expect(loadColumnOrder("items",["id","name","createdAt"])).toEqual(["name","id","createdAt"]);
    expect(loadColumnOrder("other",["id"])).toEqual(["id"]);
  });
  it("persists density by resource and falls back for corrupt data",()=>{
    const values=browser();saveDensity("items","compact");expect(loadDensity("items")).toBe("compact");expect(loadDensity("other")).toBe("comfortable");
    values.set("openadminjs.resourceTable.items.density","invalid");values.set("openadminjs.resourceTable.items.columnOrder","{");
    expect(loadDensity("items")).toBe("comfortable");expect(loadColumnOrder("items",["id"])).toEqual(["id"]);
  });
  it("handles unavailable storage and quota failures",()=>{
    vi.stubGlobal("window",{localStorage:{getItem:()=>{throw Error("blocked");},setItem:()=>{throw Error("quota");}}});
    expect(loadColumnOrder("items",["id"])).toEqual(["id"]);expect(loadDensity("items")).toBe("comfortable");
    expect(()=>saveDensity("items","compact")).not.toThrow();expect(()=>saveColumnOrder("items",["id"])).not.toThrow();
  });
});
