import {describe,it,expect} from "vitest";
import {normalizeWorkspaceQuery,workspaceHitLinks} from "./workspace-search.ts";
const known=[{name:"posts"},{name:"categories"}];
const hit={resource:"posts",resourceLabel:"Posts",id:"a b",title:"Hello"};
describe("workspace search",()=>{
 it("bounds and trims query",()=>{expect(normalizeWorkspaceQuery("  a  ")).toBe("a");expect(normalizeWorkspaceQuery("x".repeat(300)).length).toBe(256);});
 it("encodes IDs and rejects unsafe segments, unknown resources and duplicate results",()=>{
  expect(workspaceHitLinks([hit,hit,{...hit,id:".."},{...hit,id:"."},{...hit,resource:"unknown"},{...hit,id:4},{...hit,id:"bad\\path"},{...hit,id:"a/b"}],known)).toEqual([{...hit,href:"/resources/posts/a%20b"}]);
 });
 it("caps results, rejects malformed envelopes, bounds displayed strings",()=>{
  expect(()=>workspaceHitLinks({},known)).toThrow();
  const result=workspaceHitLinks(Array.from({length:70},(_,i)=>({...hit,id:String(i),title:"x".repeat(500)})),known);
  expect(result.length).toBe(60);expect(result[0].title.length).toBe(256);
 });
});
