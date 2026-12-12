import {test} from "vitest";
import assert from "node:assert/strict";
import {buildFormPayload, normalizeValue, editableFields} from "./resource-form-payload.ts";

const fields={title:{type:"text",required:true},count:{type:"number"},active:{type:"boolean"},metadata:{type:"json"},price:{type:"decimal"},status:{type:"select",options:["draft","published"]},hidden:{type:"hidden"},blocked:{type:"text",edit:false},secret:{type:"text",sensitive:true}};
test("create omits optional blanks and never coerces them to zero or false",()=>{
 const result=buildFormPayload(fields,"create",{title:"Hello",count:"",active:"",price:"",status:"",metadata:"",hidden:"hidden",secret:"secret"},null);
 assert.deepEqual(result.payload,{title:"Hello"});assert.deepEqual(result.errors,{});
});
test("edit writes only changed writable fields and preserves projected JSON",()=>{
 const result=buildFormPayload(fields,"edit",{title:"New",count:"3",metadata:'{\n  "visible": true\n}',active:"false",blocked:"new",secret:"new"},{title:"Old",count:3,metadata:{visible:true},active:false,blocked:"old"});
 assert.deepEqual(result.payload,{title:"New"});assert.deepEqual(result.errors,{});
});
test("reject malformed values and report each field",()=>{
 const result=buildFormPayload(fields,"create",{title:" ",count:"1e999",active:"maybe",metadata:"{",price:"1e4",status:"other"},null);
 assert.deepEqual(Object.keys(result.errors).sort(),["active","count","metadata","price","status","title"]);
});
test("explicit false zero and JSON null survive; decimal precision is preserved",()=>{
 const result=buildFormPayload(fields,"create",{title:"X",count:"0",active:"false",metadata:"null",price:"123456789012345678.12",status:"draft"},null);
 assert.deepEqual(result.payload,{title:"X",count:0,active:false,metadata:null,price:"123456789012345678.12",status:"draft"});
});
test("edit cannot clear a numeric or relation field via implicit zero or null",()=>{
 const result=buildFormPayload({...fields,parent:{type:"relation"}},"edit",{count:"",parent:""},{count:5,parent:"id"});
 assert.deepEqual(Object.keys(result.errors),["count","parent"]);assert.deepEqual(result.payload,{});
});
test("never serialize missing initial edit data",()=>{
 const result=buildFormPayload(fields,"edit",{title:"X"},null);
 assert.deepEqual(result.payload,{});assert.ok(result.errors._form);
});
test("initial boolean and multiselect are normalized without changing their meaning",()=>{
 assert.equal(normalizeValue(false,"boolean"),"false");assert.equal(normalizeValue(null,"boolean"),"");
 assert.equal(normalizeValue(["a","b"],"multiselect"),"a,b");
});
test("editable field filter keeps explicit password entry but excludes sensitive stored data",()=>{
 const f=editableFields({...fields,password:{type:"password",sensitive:true}},"edit").map(([key])=>key);
 assert.ok(f.includes("password"));assert.ok(!f.includes("secret"));assert.ok(!f.includes("hidden"));assert.ok(!f.includes("blocked"));
});
