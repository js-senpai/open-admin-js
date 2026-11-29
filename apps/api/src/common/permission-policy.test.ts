import {describe,expect,it} from "vitest";
import {hasExactPermission, allowedPersonalTokenScopes, effectivePersonalTokenScopes} from "./permission-policy";

const resources = [
  {name:"posts",permissions:{read:"posts.read"}},
  {name:"notifications",permissions:{read:"notifications.read"}},
  {name:"job-logs",permissions:{read:"jobs.read"}},
  {name:"alias",permissions:{read:"jobs.read"}},
  {name:"settings",permissions:{read:"settings.read"}},
  {name:"other",permissions:{read:"other.export"}},
  {name:"wild",permissions:{read:"*"}},
  {name:"duplicate",permissions:{read:"posts.read"}}
];

describe("exact permission policy",()=>{
  it("never widens custom, namespaced or manage slugs",()=>{
    for(const permission of ["jobs.export","jobs.manage","jobs.read.all","public.jobs.read","jobs.dispatch"]) expect(hasExactPermission([permission],"jobs.read")).toBe(false);
    expect(hasExactPermission(["jobs.read"],"jobs.read")).toBe(true);
    expect(hasExactPermission(["*"],"jobs.read")).toBe(true);
    expect(hasExactPermission(["*"],"")).toBe(false);
    expect(hasExactPermission(undefined,"jobs.read")).toBe(false);
  });
  it("offers only explicit eligible registry read scopes and excludes shared blocked slugs",()=>{
    expect(allowedPersonalTokenScopes(resources,["*"])).toEqual(["posts.read","notifications.read"]);
    expect(allowedPersonalTokenScopes(resources,["posts.read","jobs.read","other.export"])).toEqual(["posts.read"]);
  });
  it("intersects stored scopes with current eligible live permissions and deduplicates",()=>{
    expect(effectivePersonalTokenScopes(resources,["posts.read","notifications.read","*","jobs.read","posts.read",null],["posts.read"])).toEqual(["posts.read"]);
    expect(effectivePersonalTokenScopes(resources,["*","jobs.read","missing.read"],["*"])).toEqual([]);
    expect(effectivePersonalTokenScopes(resources,"posts.read",["*"])).toEqual([]);
  });
});
