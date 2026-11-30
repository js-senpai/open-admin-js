import {describe,it,expect} from "vitest";
import {pageRecordIds, parseBulkResult, canonicalReorder, moveRecord} from "./resource-table-actions.ts";
describe("table action boundaries",()=>{
  it("excludes missing, duplicate and synthetic ids, and caps selection at 100",()=>{
    expect(pageRecordIds([{id:"a"},{id:"b"},{id:"a"},{id:null},{id:""},{id:4},{}])).toEqual(["b"]);
    expect(pageRecordIds(Array.from({length:101},(_,i)=>({id:String(i)}))).length).toBe(100);
  });
  it("requires complete counts and unique requested failure ids",()=>{
    expect(parseBulkResult(["a","b"],{ok:1,failures:[{id:"b",message:"Denied"}]})).toEqual({ok:1,failures:[{id:"b",message:"Denied"}]});
    expect(parseBulkResult(["a"],{ok:0,failures:[{id:"a",message:"x".repeat(300)}]}).failures[0].message.length).toBe(256);
    for(const value of [{ok:2,failures:[{id:"b",message:"Denied"}]},{ok:1,failures:[{id:"z",message:"Denied"}]},{ok:0,failures:[{id:"a",message:"x"},{id:"a",message:"x"}]},null]) expect(()=>parseBulkResult(["a","b"],value)).toThrow();
  });
  it("only reorders a complete canonical contiguous page and keeps existing slots",()=>{
    const rows=[{id:"a",order:20},{id:"b",order:21}];
    const page={page:2,limit:20,total:22,pages:2};
    expect(canonicalReorder(rows,page)).toEqual({ids:["a","b"],baseIndex:20});
    expect(canonicalReorder(rows,{...page,total:40})).toBeNull();
    expect(canonicalReorder([{id:"a",order:20},{id:"b",order:22}],page)).toBeNull();
    expect(canonicalReorder([{id:"a",order:20},{id:"a",order:21}],page)).toBeNull();
    expect(canonicalReorder(rows,undefined)).toBeNull();
    expect(moveRecord(["a","b"],"b","a")).toEqual(["b","a"]);
    expect(moveRecord(["a","b"],"a","a")).toBeNull();
    expect(moveRecord(["a","b"],"x","a")).toBeNull();
  });
});
