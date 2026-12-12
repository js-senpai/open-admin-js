import {describe,it,expect} from "vitest";
import {projectResourceAccess} from "./resource-access.ts";
const resource={name:"posts",label:"Posts",permissions:{read:"posts.read",create:"posts.create",update:"posts.update",delete:"posts.delete"},fields:{title:{type:"text"},locked:{type:"text",edit:false}},actions:{archive:{label:"Archive",permission:"posts.archive"},publish:{label:"Publish",permission:"posts.publish"}}};
describe("resource UI access projection",()=>{
 it("does not treat permission names, prefixes or missing grants as authority",()=>{
  for(const grants of [null,[],["posts.*"],["posts.read"]]){
   const result=projectResourceAccess(resource,grants);
   expect(result.permissions.update).toBeUndefined();
   expect(result.permissions.delete).toBeUndefined();
   expect(result.permissions.create).toBeUndefined();
   expect(result.actions).toEqual({});
  }
 });
 it("preserves exact permissions and field restrictions without mutating metadata",()=>{
  const result=projectResourceAccess(resource,["posts.read","posts.update","posts.archive"]);
  expect(result.permissions).toEqual({read:"posts.read",update:"posts.update"});
  expect(Object.keys(result.actions??{})).toEqual(["archive"]);
  expect(result.fields.locked.edit).toBe(false);
  expect(resource.permissions.delete).toBe("posts.delete");
 });
 it("permits declared wildcard grants only, never invents unsupported operations",()=>{
  expect(projectResourceAccess(resource,["*"]).permissions).toEqual(resource.permissions);
  expect(projectResourceAccess({...resource,permissions:{read:"posts.read"}},["*"]).permissions.update).toBeUndefined();
 });
});
