// @vitest-environment jsdom
import React from "react";
import {act,cleanup,fireEvent,render,waitFor,within} from "@testing-library/react";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {AppShell} from "./app-shell";
import {useResourceAccess} from "./resource-access-context";
import {api,type ResourceMeta} from "../lib/api";
const route=vi.hoisted(()=>({pathname:"/dashboard"}));
vi.mock("next/navigation",()=>({usePathname:()=>route.pathname}));
vi.mock("next-themes",()=>({useTheme:()=>({resolvedTheme:"light",setTheme:vi.fn()})}));
vi.mock("../lib/api",()=>({api:vi.fn()}));
const meta:ResourceMeta={name:"posts",label:"Posts",permissions:{read:"posts.read",update:"posts.update"},fields:{}};
const me={email:"fixture@example.test",permissions:["posts.read","posts.update"]};
const hit={resource:"posts",resourceLabel:"Posts",id:"one",title:"First result"};
function Probe(){const {resource,loading}=useResourceAccess(meta);return <span>{loading?"grant pending":resource?.permissions.update?"grant ready":"grant denied"}</span>;}
function mount(){return render(<AppShell><Probe/></AppShell>);}
function fixture(){vi.mocked(api).mockResolvedValueOnce(me).mockResolvedValueOnce([meta]).mockResolvedValueOnce({enabled:false});}
const dialogShow=Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype,"showModal");
const dialogClose=Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype,"close");
beforeEach(()=>{
 if(!HTMLDialogElement.prototype.showModal) Object.defineProperty(HTMLDialogElement.prototype,"showModal",{configurable:true,writable:true,value:function(){}});
 if(!HTMLDialogElement.prototype.close) Object.defineProperty(HTMLDialogElement.prototype,"close",{configurable:true,writable:true,value:function(){}});
 vi.spyOn(HTMLDialogElement.prototype,"showModal").mockImplementation(function(this:HTMLDialogElement){this.setAttribute("open","");});
 vi.spyOn(HTMLDialogElement.prototype,"close").mockImplementation(function(this:HTMLDialogElement){this.removeAttribute("open");});
});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.resetAllMocks();route.pathname="/dashboard";if(dialogShow)Object.defineProperty(HTMLDialogElement.prototype,"showModal",dialogShow);else Reflect.deleteProperty(HTMLDialogElement.prototype,"showModal");if(dialogClose)Object.defineProperty(HTMLDialogElement.prototype,"close",dialogClose);else Reflect.deleteProperty(HTMLDialogElement.prototype,"close");});
it("fails closed on navigation load error and retries with actual grants",async()=>{
 vi.mocked(api).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce([]);
 const view=mount();
 await waitFor(()=>expect(view.getByText("grant denied")).toBeTruthy());
 fixture();
 fireEvent.click(view.getByRole("button",{name:"Retry navigation"}));
 await waitFor(()=>expect(view.getByText("grant ready")).toBeTruthy());
 expect(view.getByRole("link",{name:"Posts"})).toBeTruthy();
});
it("opens command search, focuses input and restores focus on close",async()=>{
 fixture();const view=mount();
 await waitFor(()=>expect(view.getByText("grant ready")).toBeTruthy());
 const trigger=view.getAllByRole("button",{name:"Search resources"})[0]!;
 trigger.focus();fireEvent.click(trigger);
 const dialog=view.getByRole("dialog",{name:"Search workspace"});
 const input=within(dialog).getByRole("searchbox",{name:"Search resources"});
 expect(document.activeElement).toBe(input);
 fireEvent.click(within(dialog).getByRole("button",{name:"Close search"}));
 expect(dialog.hasAttribute("open")).toBe(false);
 expect(document.activeElement).toBe(trigger);
});
it("aborts and ignores late searches, clears results on close and reopening",async()=>{
 fixture();let resolveLate!:(value:unknown)=>void;
 vi.mocked(api).mockImplementationOnce(()=>new Promise(resolve=>{resolveLate=resolve;})).mockResolvedValueOnce([{...hit,title:"Fresh result"}]);
 const view=mount();await waitFor(()=>expect(view.getByText("grant ready")).toBeTruthy());
 fireEvent.keyDown(document,{key:"k",ctrlKey:true});
 const input=view.getByRole("searchbox",{name:"Search resources"});
 fireEvent.change(input,{target:{value:"old"}});
 await waitFor(()=>expect(api).toHaveBeenCalledTimes(4));
 const signal=vi.mocked(api).mock.calls[3]?.[1]?.signal;
 fireEvent.change(input,{target:{value:"new"}});
 await waitFor(()=>expect(view.getByText("Fresh result")).toBeTruthy());
 expect(signal?.aborted).toBe(true);
 await act(async()=>resolveLate([hit]));
 expect(view.queryByText("First result")).toBeNull();
 fireEvent.click(view.getByRole("button",{name:"Close search"}));
 fireEvent.keyDown(document,{key:"k",ctrlKey:true});
 expect((view.getByRole("searchbox") as HTMLInputElement).value).toBe("");
 expect(view.queryByText("Fresh result")).toBeNull();
});
it("supports search retry and bounded input",async()=>{
 fixture();vi.mocked(api).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce([hit]);
 const view=mount();await waitFor(()=>expect(view.getByText("grant ready")).toBeTruthy());
 fireEvent.keyDown(document,{key:"k",metaKey:true});
 fireEvent.change(view.getByRole("searchbox"),{target:{value:"x".repeat(300)}});
 await waitFor(()=>expect(view.getByRole("button",{name:"Retry search"})).toBeTruthy());
 expect((view.getByRole("searchbox") as HTMLInputElement).value.length).toBe(256);
 fireEvent.click(view.getByRole("button",{name:"Retry search"}));
 await waitFor(()=>expect(view.getByRole("link",{name:/First result/})).toBeTruthy());
});
it("uses a single modal for mobile navigation and closes on route change",async()=>{
 fixture();const view=mount();await waitFor(()=>expect(view.getByText("grant ready")).toBeTruthy());
 const trigger=view.getByRole("button",{name:"Open navigation"});trigger.focus();fireEvent.click(trigger);
 const dialog=view.getByRole("dialog",{name:"Workspace navigation"});
 expect(document.activeElement).toBe(within(dialog).getByRole("button",{name:"Close navigation"}));
 fireEvent.keyDown(document,{key:"k",ctrlKey:true});
 expect(view.getAllByRole("dialog")).toHaveLength(1);
 expect(view.getByRole("dialog",{name:"Search workspace"})).toBeTruthy();
 route.pathname="/profile";view.rerender(<AppShell><Probe/></AppShell>);
 expect(dialog.hasAttribute("open")).toBe(false);
});

it("keeps navigation usable when optional AI status fails",async()=>{
 vi.mocked(api).mockResolvedValueOnce(me).mockResolvedValueOnce([meta]).mockRejectedValueOnce(new Error("AI offline"));
 const view=mount();
 await waitFor(()=>expect(view.getByText("grant ready")).toBeTruthy());
 expect(view.getByRole("link",{name:"Posts"})).toBeTruthy();
 expect(view.queryByRole("link",{name:"Assistant"})).toBeNull();
 expect(view.queryByRole("button",{name:"Retry navigation"})).toBeNull();
});
it("closes mobile navigation on desktop resize or native cancel",async()=>{
 fixture();const view=mount();await waitFor(()=>expect(view.getByText("grant ready")).toBeTruthy());
 const trigger=view.getByRole("button",{name:"Open navigation"});
 trigger.focus();fireEvent.click(trigger);
 const dialog=view.getByRole("dialog",{name:"Workspace navigation"});
 fireEvent(window,new Event("resize"));
 expect(dialog.hasAttribute("open")).toBe(false);
 fireEvent.click(trigger);
 fireEvent(dialog,new Event("cancel",{cancelable:true}));
 expect(dialog.hasAttribute("open")).toBe(false);
});

it("groups operational screens and gates links by server-provided grants",async()=>{
 const notification:ResourceMeta={name:"notifications",label:"Notifications",permissions:{read:"notifications.read"},fields:{}};
 const audit:ResourceMeta={name:"audit-logs",label:"Audit Logs",permissions:{read:"audit-logs.read"},fields:{}};
 const jobs:ResourceMeta={name:"job-logs",label:"Job Logs",permissions:{read:"jobs.read"},fields:{}};
 vi.mocked(api).mockResolvedValueOnce({email:"fixture@example.test",permissions:["jobs.read","notifications.read","audit-logs.read"]}).mockResolvedValueOnce([notification,audit,jobs]).mockResolvedValueOnce({enabled:false});
 const view=mount();await waitFor(()=>expect(view.getByRole("link",{name:"Jobs"})).toBeTruthy());
 expect(view.getByRole("link",{name:"Job logs"}).getAttribute("href")).toBe("/resources/job-logs");
 expect(view.getAllByRole("link",{name:"Notifications"}).some(link=>link.getAttribute("href")==="/notifications")).toBe(true);
 expect(view.getByRole("link",{name:"Audit logs"}).getAttribute("href")).toBe("/resources/audit-logs");
});
it("does not show Jobs when jobs.read is absent",async()=>{
 vi.mocked(api).mockResolvedValueOnce({email:"fixture@example.test",permissions:["posts.read"]}).mockResolvedValueOnce([meta]).mockResolvedValueOnce({enabled:false});
 const view=mount();await waitFor(()=>expect(view.getByRole("link",{name:"Posts"})).toBeTruthy());expect(view.queryByRole("link",{name:"Jobs"})).toBeNull();
});
