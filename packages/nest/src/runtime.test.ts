import { describe, expect, it, vi, afterEach } from "vitest";
import { BadRequestException, ForbiddenException, HttpException } from "@nestjs/common";
import type { ArgumentsHost } from "@nestjs/common";
import type { ResourceConfig } from "@openadminjs/core";
import { safeData, sanitizeRecord, auditSnapshot, redact, isOutOfListScope, systemScope } from "./resource-policy.js";
import { buildWhere, buildOperatorClause, buildOrderBy, coerceFilterComparable } from "./resource-query.js";
import { ApiExceptionFilter } from "./api-exception.filter.js";

const user={id:"u1",permissions:["items.read"]};
const admin={id:"admin",permissions:["*"]};
const resource:ResourceConfig={name:"items",label:"Items",model:"item",permissions:{read:"items.read"},listScope:{type:"userOwns",field:"ownerId",bypassPermissions:["items.all"]},fields:{
  id:{type:"id"}, name:{type:"text",searchable:true,filterable:true,sortable:true},
  ownerId:{type:"text",edit:false}, passwordHash:{type:"password"}, confidential:{type:"text",searchable:true,filterable:true,sortable:true,permissions:{read:"items.private",update:"items.private"}},
  amount:{type:"number",filterable:true}, active:{type:"boolean",filterable:true}, createdAt:{type:"datetime",filterable:true,sortable:true}, payload:{type:"json"}, total:{type:"computed"}
}};
afterEach(()=>vi.unstubAllEnvs());
describe("resource policy",()=>{
  it("rejects unknown, immutable, sensitive, computed and permission-protected writes",()=>{
    for(const data of [{id:"x"},{passwordHash:"x"},{total:1},{ownerId:"u2"},{confidential:"x"}])expect(()=>safeData(resource,data,"edit",user)).toThrow(ForbiddenException);
    expect(()=>safeData(resource,{unknown:1},"create",user)).toThrow(BadRequestException);
    expect(safeData(resource,{name:"new"},"edit",user)).toEqual({name:"new"});
    expect(safeData(resource,{confidential:"x"},"edit",admin)).toEqual({confidential:"x"});
  });
  it("enforces owner scope and explicit bypass",()=>{
    expect(isOutOfListScope(resource,user,{ownerId:"u1"})).toBe(false);
    expect(isOutOfListScope(resource,user,{ownerId:"u2"})).toBe(true);
    expect(isOutOfListScope(resource,{id:"u1",permissions:["items.all"]},{ownerId:"u2"})).toBe(false);
    expect(isOutOfListScope(resource,admin,{ownerId:"u2"})).toBe(false);
  });
  it("redacts top-level denied and sensitive fields, and excludes audit JSON",()=>{
    const record={id:"1",name:"x",passwordHash:"hidden",confidential:"private",unknown:"x",payload:{value:1}};
    expect(sanitizeRecord(resource,record,user)).toEqual({id:"1",name:"x",payload:{value:1}});
    expect(auditSnapshot(resource,record)).toEqual({id:"1",name:"x",confidential:"private"});
    expect(redact({nested:[{apiKey:"hidden",name:"ok"}]})).toEqual({nested:[{name:"ok"}]});
  });
  it("protects reserved AI settings regardless of case on record/write paths",()=>{
    const settings:ResourceConfig={...resource,name:"settings",fields:{key:{type:"text"},value:{type:"text"}}};
    expect(systemScope(settings)).toEqual({NOT:{OR:["ai.","aI.","Ai.","AI."].map(prefix=>({key:{startsWith:prefix}}))}});
    expect(isOutOfListScope(settings,admin,{key:"AI.secret"})).toBe(true);
    expect(sanitizeRecord(settings,{key:"AI.secret",value:"x"},admin)).toEqual({});
    expect(()=>safeData(settings,{key:"AI.secret"},"create",admin)).toThrow(ForbiddenException);
  });
  it("never returns historical before/after audit snapshots",()=>{
    const audit:ResourceConfig={...resource,name:"audit-logs",fields:{id:{type:"id"},before:{type:"json"},after:{type:"json"}}};
    expect(sanitizeRecord(audit,{id:"1",before:{x:1},after:{x:2}},admin)).toEqual({id:"1"});
  });
});
describe("resource query",()=>{
  it("searches only readable fields with provider-specific case option",()=>{
    vi.stubEnv("DATABASE_URL","postgresql://localhost/test");
    expect(buildWhere(resource,{search:"a"},user)).toEqual({AND:[{OR:[{name:{contains:"a",mode:"insensitive"}}]}]});
    vi.stubEnv("DATABASE_URL","file:test.db");
    expect(buildWhere(resource,{search:"a"},user)).toEqual({AND:[{OR:[{name:{contains:"a"}}]}]});
  });
  it("coerces numeric, boolean and date filters and combines clauses",()=>{
    expect(buildWhere(resource,{"filter[amount][gte]":"12","filter[active]":"false"},user)).toEqual({AND:[{amount:{gte:12}},{active:false}]});
    expect(buildOperatorClause(resource,"amount","in","1, 2",user)).toEqual({amount:{in:[1,2]}});
    expect(coerceFilterComparable(resource.fields.createdAt!,"2025-01-01")).toEqual(new Date("2025-01-01"));
  });
  it("rejects denied fields, invalid scalars and operators",()=>{
    for(const [field,op,value] of [["confidential","eq","x"],["id","eq","x"],["amount","eq","NaN"],["active","eq","yes"],["amount","contains","x"],["name","bogus","x"],["createdAt","gt","invalid"]] as const)expect(()=>buildOperatorClause(resource,field,op,value,user)).toThrow(BadRequestException);
    expect(buildOrderBy(resource,"confidential:asc",user)).toEqual({createdAt:"asc"});
    expect(buildOrderBy(resource,"name:asc",user)).toEqual({name:"asc"});
  });
});
describe("HTTP exception mapping",()=>{
  function response(exception:unknown,headersSent=false) {
    const res={headersSent,status:vi.fn(),json:vi.fn(),getHeader:vi.fn(()=> "req-1")};res.status.mockReturnValue(res);
    const host={getType:()=> "http",switchToHttp:()=>({getResponse:()=>res})} as unknown as ArgumentsHost;
    new ApiExceptionFilter().catch(exception,host);return res;
  }
  it("maps client errors and Prisma conflicts, hides internal errors",()=>{
    const bad=response(new BadRequestException({message:"bad",code:"INVALID",details:{field:"name"}}));
    expect(bad.status).toHaveBeenCalledWith(400);expect(bad.json).toHaveBeenCalledWith({statusCode:400,code:"INVALID",message:"bad",requestId:"req-1",details:{field:"name"}});
    expect(response({code:"P2002",message:"internal"}).status).toHaveBeenCalledWith(409);
    expect(response({code:"P2025"}).status).toHaveBeenCalledWith(404);
    expect(response(new HttpException("private detail",500)).json).toHaveBeenCalledWith({statusCode:500,code:"INTERNAL_ERROR",message:"Internal request failure",requestId:"req-1"});
    expect(response(new Error("secret"),true).json).not.toHaveBeenCalled();
  });
});

describe("nested response hardening",()=>{
  const nested:ResourceConfig={...resource,fields:{...resource.fields,relationId:{type:"relation",resource:"users"},tags:{type:"multiselect"},price:{type:"decimal"},createdAt:{type:"datetime"},summary:{type:"computed"}}};
  it("does not return expanded relation or computed objects even for wildcard permissions",()=>{
    const row={id:"1",relationId:{id:"u2",email:"private@example.test",passwordHash:"fixture"},summary:{private:"value"}};
    expect(sanitizeRecord(nested,row,admin)).toEqual({id:"1"});
  });
  it("recursively redacts declared JSON while preserving ordinary scalars, dates and decimal serialization",()=>{
    const date=new Date("2025-01-01T00:00:00Z");
    class DecimalFixture { toJSON(){return "12.3400";} }
    const record={id:"1",relationId:"u2",tags:["a","b"],price:new DecimalFixture(),createdAt:date,payload:{count:0,enabled:false,nested:[{apiKey:"fixture",name:"ok",secret:"fixture"},null],empty:{}}};
    expect(sanitizeRecord(nested,record,user)).toEqual({id:"1",relationId:"u2",tags:["a","b"],price:"12.3400",createdAt:date,payload:{count:0,enabled:false,nested:[{name:"ok"},null],empty:{}}});
  });
  it("drops unsafe scalar objects and mixed multiselect arrays; bounds cyclic JSON",()=>{
    const cyclic:Record<string,unknown>={name:"ok"};cyclic.loop=cyclic;
    expect(sanitizeRecord(nested,{name:{email:"private"},tags:["a",{private:"value"}],payload:cyclic},user)).toEqual({payload:{name:"ok",loop:null}});
  });
  it("does not treat prototype properties as readable keys",()=>{
    const payload=JSON.parse('{"__proto__":{"polluted":true},"constructor":{"name":"bad"},"ok":1}');
    expect(sanitizeRecord(nested,{payload},user)).toEqual({payload:{ok:1}});
  });
});
