import { describe, expect, it } from "vitest";
import { filterOperators, filterableFields, appendFilters, validateFilters, pageWindow, maxReachablePage, validPageSize } from "./resource-list-query.ts";

const fields = { title: {type:"text",filterable:true}, count:{type:"number",filterable:true}, active:{type:"boolean",filterable:true}, date:{type:"date",filterable:true}, status:{type:"select",filterable:true,options:["draft","live"]}, secret:{type:"text",filterable:true,sensitive:true}, meta:{type:"json",filterable:true}, blocked:{type:"text",list:false,filterable:true}, owner:{type:"relation",filterable:true} };
describe("resource list query", () => {
  it("only exposes supported visible filterable fields and compatible operators", () => {
    expect(filterableFields(fields).map(([name])=>name)).toEqual(["title","count","active","date","status","owner"]);
    expect(filterOperators(fields.count)).toEqual(["eq","ne","gt","gte","lt","lte"]);
    expect(filterOperators(fields.active)).toEqual(["eq","ne"]);
    expect(filterOperators(fields.owner)).toEqual(["eq","ne"]);
    expect(filterOperators(fields.title)).toContain("contains");
  });
  it("preserves false, zero and special characters without creating extra query keys", () => {
    const filters=[{field:"title",op:"contains",value:"a&filter[count]=9"},{field:"count",op:"gte",value:"0"},{field:"active",op:"eq",value:"false"}];
    expect(validateFilters(fields,filters)).toBeNull();
    const query=new URLSearchParams({page:"1",limit:"20"});
    appendFilters(query,fields,filters);
    const roundtrip=new URLSearchParams(query.toString());
    expect([...roundtrip.entries()]).toEqual([["page","1"],["limit","20"],["filter[title][contains]","a&filter[count]=9"],["filter[count][gte]","0"],["filter[active][eq]","false"]]);
  });
  it("rejects duplicate field/operator, forbidden fields, invalid number, date, enum and boolean", () => {
    const invalid=[
      [{field:"count",op:"gte",value:"1e999"}],
      [{field:"count",op:"eq",value:"0x10"}],
      [{field:"date",op:"eq",value:"2026-02-30"}],
      [{field:"active",op:"contains",value:"true"}],
      [{field:"active",op:"eq",value:"maybe"}],
      [{field:"status",op:"eq",value:"other"}],
      [{field:"secret",op:"eq",value:"x"}],
      [{field:"title",op:"eq",value:"x"},{field:"title",op:"eq",value:"y"}],
      [{field:"title",op:"eq",value:""}],
      [{field:"title",op:"eq",value:"\u0000"}]
    ];
    for(const filters of invalid) expect(validateFilters(fields,filters)).not.toBeNull();
  });
  it("bounds number and encoded length of filters before modifying params",()=>{
    const many=Object.fromEntries(Array.from({length:9},(_,i)=>["f"+i,{type:"text",filterable:true}]));
    const filters=Object.keys(many).map(field=>({field,op:"eq",value:"x"}));
    expect(validateFilters(many,filters)).not.toBeNull();
    expect(validateFilters(fields,[{field:"title",op:"eq",value:"x".repeat(257)}])).not.toBeNull();
    expect(validateFilters(many,Object.keys(many).slice(0,8).map(field=>({field,op:"eq",value:"я".repeat(256)})))).not.toBeNull();
    const params=new URLSearchParams({page:"1"});
    expect(()=>appendFilters(params,fields,[{field:"secret",op:"eq",value:"x"}])).toThrow();
    expect(params.toString()).toBe("page=1");
  });
  it("bounds page windows to server offset and validates supported sizes",()=>{
    expect(pageWindow(1,2)).toEqual([1,2]);
    expect(pageWindow(99,100)).toEqual([96,97,98,99,100]);
    expect(maxReachablePage(999999,100)).toBe(10001);
    expect(maxReachablePage(2,20)).toBe(2);
    expect(validPageSize(50)).toBe(true);
    expect(validPageSize(101)).toBe(false);
  });
});
