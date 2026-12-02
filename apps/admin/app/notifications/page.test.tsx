// @vitest-environment jsdom
import React from "react";
import {cleanup,fireEvent,render,waitFor} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import NotificationsPage from "./page";
import {ResourceAccessContext} from "../../components/resource-access-context";
import {api} from "../../lib/api";
vi.mock("../../components/app-shell",()=>({AppShell:({children}:{children:React.ReactNode})=><>{children}</>}));
vi.mock("../../lib/api",()=>({api:vi.fn()}));
const row:{id:string;title:string;body:string|null;readAt:string|null;createdAt:string}={id:"note/1",title:"Maintenance notice",body:"Scheduled work",readAt:null,createdAt:"2026-11-30T10:00:00.000Z"};
const response=(data=[row])=>({data,meta:{total:data.length,page:1,limit:20,pages:1}});
function mount(grants:string[]|null=["notifications.read"]){return render(<ResourceAccessContext.Provider value={{grants,loading:false}}><NotificationsPage/></ResourceAccessContext.Provider>);}
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.resetAllMocks();vi.unstubAllGlobals();});
it("does not request or expose controls without read permission",()=>{
 const view=mount([]);expect(view.getByRole("alert").textContent).toContain("permission");expect(api).not.toHaveBeenCalled();expect(view.queryByRole("button",{name:"Create notification"})).toBeNull();
});
it("keeps a viewer read-only and shows the returned inbox",async()=>{
 vi.mocked(api).mockResolvedValueOnce(response());const view=mount();
 await waitFor(()=>expect(view.getByText("Maintenance notice")).toBeTruthy());
 expect(view.getByText("Scheduled work")).toBeTruthy();expect(view.queryByRole("button",{name:"Create notification"})).toBeNull();expect(view.queryByRole("button",{name:"Mark read"})).toBeNull();expect(view.queryByRole("button",{name:"Delete"})).toBeNull();
});
it("shows only granted controls and encodes action record IDs",async()=>{
 vi.mocked(api).mockResolvedValueOnce(response()).mockResolvedValueOnce({ok:true}).mockResolvedValueOnce(response([{...row,readAt:"2026-11-30T11:00:00.000Z"}]));
 const view=mount(["notifications.read","notifications.update"]);await waitFor(()=>expect(view.getByText("Maintenance notice")).toBeTruthy());
 fireEvent.click(view.getByRole("button",{name:"Mark read"}));await waitFor(()=>expect(view.getByRole("button",{name:"Mark unread"})).toBeTruthy());
 expect(vi.mocked(api).mock.calls[1]?.[0]).toBe("/admin/resources/notifications/note%2F1/actions/mark-read");expect(view.queryByRole("button",{name:"Delete"})).toBeNull();
});
it("creates notifications only with create permission and refreshes the inbox",async()=>{
 vi.mocked(api).mockResolvedValueOnce(response([])).mockResolvedValueOnce({id:"new"}).mockResolvedValueOnce(response([{...row,id:"new",title:"New alert"}]));
 const view=mount(["notifications.read","notifications.create"]);await waitFor(()=>expect(view.getByText("No notifications yet.")).toBeTruthy());
 fireEvent.change(view.getByLabelText("Title"),{target:{value:"  New alert  "}});fireEvent.change(view.getByLabelText("Body (optional)"),{target:{value:"  Details  "}});
 fireEvent.click(view.getByRole("button",{name:"Create notification"}));await waitFor(()=>expect(view.getByText("New alert")).toBeTruthy());
 expect(vi.mocked(api).mock.calls[1]?.[1]).toMatchObject({method:"POST",body:JSON.stringify({title:"New alert",body:"Details"})});
});
it("redacts server errors and supports explicit inbox retry",async()=>{
 vi.mocked(api).mockRejectedValueOnce(new Error("private backend address")).mockResolvedValueOnce(response());const view=mount();
 await waitFor(()=>expect(view.getByRole("alert").textContent).toContain("Unable to load"));expect(view.queryByText("private backend address")).toBeNull();
 fireEvent.click(view.getByRole("button",{name:"Retry"}));await waitFor(()=>expect(view.getByText("Maintenance notice")).toBeTruthy());
});
it("aborts inbox loading on unmount",()=>{
 let signal:AbortSignal|undefined;vi.mocked(api).mockImplementationOnce((_path,options)=>{signal=options?.signal as AbortSignal;return new Promise(()=>{});});
 const view=mount();expect(signal?.aborted).toBe(false);view.unmount();expect(signal?.aborted).toBe(true);
});

it("shows delete only with delete permission and confirms before removal",async()=>{
 vi.spyOn(window,"confirm").mockReturnValue(true);
 vi.mocked(api).mockResolvedValueOnce(response()).mockResolvedValueOnce({ok:true}).mockResolvedValueOnce(response([]));
 const view=mount(["notifications.read","notifications.delete"]);
 await waitFor(()=>expect(view.getByText("Maintenance notice")).toBeTruthy());
 expect(view.queryByRole("button",{name:"Mark read"})).toBeNull();
 fireEvent.click(view.getByRole("button",{name:"Delete"}));
 await waitFor(()=>expect(view.getByText("No notifications yet.")).toBeTruthy());
 expect(vi.mocked(api).mock.calls[1]?.[0]).toBe("/admin/resources/notifications/note%2F1");
 expect(vi.mocked(api).mock.calls[1]?.[1]).toMatchObject({method:"DELETE"});
});
