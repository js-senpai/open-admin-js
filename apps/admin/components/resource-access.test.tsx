// @vitest-environment jsdom
import React from "react";
import {cleanup,render} from "@testing-library/react";
import {afterEach,expect,it} from "vitest";
import {ResourceAccessContext,useResourceAccess} from "./resource-access-context";
import type {ResourceMeta} from "../lib/api";
const meta:ResourceMeta={name:"posts",label:"Posts",permissions:{read:"posts.read",update:"posts.update",delete:"posts.delete"},fields:{}};
function Probe(){const {resource,loading}=useResourceAccess(meta);return <div>{loading?"loading":Object.keys(resource?.permissions??{}).join(",")||"read only"}</div>;}
afterEach(cleanup);
it("fails closed while auth grants are pending or unavailable",()=>{
 const view=render(<Probe/>);
 expect(view.getByText("loading")).toBeTruthy();
 view.rerender(<ResourceAccessContext.Provider value={{grants:null,loading:false}}><Probe/></ResourceAccessContext.Provider>);
 expect(view.getByText("read only")).toBeTruthy();
});
it("updates projected access when grants change",()=>{
 const view=render(<ResourceAccessContext.Provider value={{grants:["posts.read","posts.update"],loading:false}}><Probe/></ResourceAccessContext.Provider>);
 expect(view.getByText("read,update")).toBeTruthy();
 view.rerender(<ResourceAccessContext.Provider value={{grants:["posts.read"],loading:false}}><Probe/></ResourceAccessContext.Provider>);
 expect(view.getByText("read")).toBeTruthy();
});
