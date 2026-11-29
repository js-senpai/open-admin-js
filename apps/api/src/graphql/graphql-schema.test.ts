import "reflect-metadata";
import { describe, expect, it } from "vitest";
import { ValidationPipe } from "@nestjs/common";
import { AdminResourceListArgs, AdminResourceRecordArgs } from "./admin-resources.args";
import { AdminResourcesResolver } from "./admin-resources.resolver";

describe("GraphQL schema (admin resources)", () => {
  it("exposes design:type metadata for args fields when the compiler does not emit it", () => {
    expect(Reflect.getMetadata("design:type", AdminResourceListArgs.prototype, "name")).toBe(String);
    expect(Reflect.getMetadata("design:type", AdminResourceListArgs.prototype, "page")).toBe(Number);
    expect(Reflect.getMetadata("design:type", AdminResourceListArgs.prototype, "filter")).toBeTruthy();
    expect(Reflect.getMetadata("design:type", AdminResourceRecordArgs.prototype, "id")).toBe(String);
  });

  it("exposes design:paramtypes for Nest GraphQL when the compiler does not emit it", () => {
    expect(
      Reflect.getMetadata("design:paramtypes", AdminResourcesResolver.prototype, "adminResourceList")
    ).toEqual([AdminResourceListArgs, Object]);
    expect(
      Reflect.getMetadata("design:paramtypes", AdminResourcesResolver.prototype, "adminResourceRecord")
    ).toEqual([AdminResourceRecordArgs, Object]);
    expect(
      Reflect.getMetadata("design:paramtypes", AdminResourcesResolver.prototype, "adminRegisteredResourceNames")
    ).toEqual([Object]);
  });

});

describe("GraphQL args under production global validation",()=>{
  const pipe=new ValidationPipe({whitelist:true,forbidNonWhitelisted:true,transform:true});
  const list=(input:unknown)=>pipe.transform(input,{type:"body",metatype:AdminResourceListArgs});
  const record=(input:unknown)=>pipe.transform(input,{type:"body",metatype:AdminResourceRecordArgs});
  it("accepts declared list and record arguments",async()=>{
    const input={name:"settings",page:1,limit:1,search:"fixture",sort:"createdAt:desc",locale:"en",filter:{key:{eq:"public"}}};
    expect(await list(input)).toMatchObject(input);
    expect(await record({name:"settings",id:"fixture"})).toMatchObject({name:"settings",id:"fixture"});
  });
  it("rejects extra properties and invalid bounds without rejecting omitted optionals",async()=>{
    await expect(list({name:"settings"})).resolves.toMatchObject({name:"settings"});
    for(const value of [{name:"settings",unknown:true},{name:"settings",page:0},{name:"settings",limit:-1},{name:1}])await expect(list(value)).rejects.toThrow();
    await expect(record({name:"settings",id:""})).rejects.toThrow();
  });
});
