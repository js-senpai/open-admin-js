// @vitest-environment jsdom
import React from "react";
import {act,cleanup,fireEvent,render,waitFor} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import DetailPage from "../app/resources/[resource]/[id]/page";
import {ResourceAccessContext} from "./resource-access-context";
import {api,type ResourceMeta} from "../lib/api";
const params=vi.hoisted(()=>({resource:"posts",id:"one"}));
const grants=vi.hoisted(()=>({value:["posts.read"]}));
vi.mock("next/navigation",()=>({useParams:()=>params,useRouter:()=>({push:vi.fn(),refresh:vi.fn()})}));
vi.mock("./app-shell",()=>({AppShell:({children}:{children:React.ReactNode})=><ResourceAccessContext.Provider value={{grants:grants.value,loading:false}}>{children}</ResourceAccessContext.Provider>}));
vi.mock("../lib/api",()=>({api:vi.fn()}));
const meta:ResourceMeta={name:"posts",label:"Posts",permissions:{read:"posts.read",update:"posts.update",delete:"posts.delete"},fields:{title:{type:"text"},password:{type:"password"},count:{type:"number"}},actions:{archive:{permission:"posts.archive",label:"Archive"}}};
afterEach(()=>{cleanup();vi.resetAllMocks();params.id="one";grants.value=["posts.read"];});
it("renders read-only details without write controls or password values",async()=>{
 vi.mocked(api).mockResolvedValueOnce([meta]).mockResolvedValueOnce({id:"one",title:"First",password:"secret",count:4});
 const view=render(<DetailPage/>);
 await waitFor(()=>expect(view.getByText("First")).toBeTruthy());
 expect(view.queryByText("secret")).toBeNull();
 expect(view.queryByRole("link",{name:"Edit"})).toBeNull();
 expect(view.queryByRole("button",{name:"Delete"})).toBeNull();
 expect(view.queryByRole("button",{name:"Archive"})).toBeNull();
 expect(view.queryByRole("button",{name:"Edit title"})).toBeNull();
});
it("fences detail reads across route changes",async()=>{
 let release!:(value:unknown)=>void;
 vi.mocked(api).mockResolvedValueOnce([meta]).mockImplementationOnce(()=>new Promise(resolve=>{release=resolve;})).mockResolvedValueOnce([meta]).mockResolvedValueOnce({id:"two",title:"Fresh"});
 const view=render(<DetailPage/>);
 await waitFor(()=>expect(api).toHaveBeenCalledTimes(2));
 params.id="two";view.rerender(<DetailPage/>);
 await waitFor(()=>expect(view.getByText("Fresh")).toBeTruthy());
 expect(vi.mocked(api).mock.calls[1]?.[1]?.signal?.aborted).toBe(true);
 await act(async()=>{release({id:"one",title:"Stale"});});
 expect(view.queryByText("Stale")).toBeNull();
});
it("validates quick edit and makes the edit trigger keyboard accessible",async()=>{
 grants.value=["posts.read","posts.update"];
 vi.mocked(api).mockResolvedValueOnce([meta]).mockResolvedValueOnce({id:"one",title:"First",count:4});
 const view=render(<DetailPage/>);
 await waitFor(()=>expect(view.getByRole("button",{name:"Edit count"})).toBeTruthy());
 const trigger=view.getByRole("button",{name:"Edit count"});
 expect(trigger.className).not.toContain("invisible");
 fireEvent.click(trigger);
 const editor=view.getByLabelText("Edit count");
 fireEvent.change(editor,{target:{value:""}});
 fireEvent.keyDown(editor,{key:"Enter"});
 expect(view.getByRole("alert").textContent).toContain("Clearing");
 expect(api).toHaveBeenCalledTimes(2);
 fireEvent.keyDown(editor,{key:"Escape"});
 expect(document.activeElement).toBe(view.getByRole("button",{name:"Edit count"}));
});

it("releases the shared mutation lock after an action and allows the next explicit action",async()=>{
 grants.value=["posts.read","posts.archive"];
 vi.mocked(api).mockResolvedValueOnce([meta]).mockResolvedValueOnce({id:"one",title:"First"}).mockResolvedValueOnce({id:"one",title:"Archived"}).mockResolvedValueOnce({id:"one",title:"Archived again"});
 const view=render(<DetailPage/>);
 await waitFor(()=>expect(view.getByRole("button",{name:"Archive"})).toBeTruthy());
 fireEvent.click(view.getByRole("button",{name:"Archive"}));
 await waitFor(()=>expect(view.getByText("Archived")).toBeTruthy());
 fireEvent.click(view.getByRole("button",{name:"Archive"}));
 await waitFor(()=>expect(view.getByText("Archived again")).toBeTruthy());
 expect(api).toHaveBeenCalledTimes(4);
});
