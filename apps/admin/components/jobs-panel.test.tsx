// @vitest-environment jsdom
import React from "react";
import {cleanup,fireEvent,render,waitFor} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import {JobsPanel} from "./jobs-panel";
import {ResourceAccessContext} from "./resource-access-context";
import {api,ApiError} from "../lib/api";
vi.mock("../lib/api",async importOriginal=>({...await importOriginal<typeof import("../lib/api")>(),api:vi.fn()}));
const stats={availability:"available",counts:{waiting:2,active:1,completed:3,failed:0,delayed:0},recent:[{id:"j1",name:"maintenance.sync",status:"completed",createdAt:"2026-11-30T10:00:00.000Z"}]};
function mount(grants:string[]|null=["jobs.read"]){return render(<ResourceAccessContext.Provider value={{grants,loading:false}}><JobsPanel/></ResourceAccessContext.Provider>);}
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.resetAllMocks();vi.unstubAllGlobals();});
it("shows queue counts and history to readers without dispatch controls",async()=>{
 vi.mocked(api).mockResolvedValueOnce(stats);const view=mount();
 await waitFor(()=>expect(view.getByText("maintenance.sync")).toBeTruthy());
 expect(view.getByLabelText("waiting jobs").textContent).toBe("2");
 expect(view.queryByRole("button",{name:"Dispatch sync job"})).toBeNull();
});
it("reuses the same request ID after uncertain dispatch and refreshes after acknowledgement",async()=>{
 vi.stubGlobal("crypto",{randomUUID:()=>"123e4567-e89b-42d3-a456-426614174000"});
 vi.mocked(api).mockResolvedValueOnce(stats).mockRejectedValueOnce(new ApiError("private server detail",503)).mockResolvedValueOnce({id:"j1"}).mockResolvedValueOnce(stats);
 const view=mount(["jobs.read","jobs.dispatch"]);
 await waitFor(()=>expect((view.getByRole("button",{name:"Dispatch sync job"}) as HTMLButtonElement).disabled).toBe(false));
 fireEvent.click(view.getByRole("button",{name:"Dispatch sync job"}));
 await waitFor(()=>expect(view.getByRole("button",{name:"Retry sync job"})).toBeTruthy());
 expect(view.getByRole("alert").textContent).toContain("outcome is unknown");expect(view.queryByText("private server detail")).toBeNull();
 fireEvent.click(view.getByRole("button",{name:"Retry sync job"}));
 await waitFor(()=>expect(view.getByText(/Sync job accepted/)).toBeTruthy());
 const calls=vi.mocked(api).mock.calls.filter(([path])=>String(path).startsWith("/jobs/dispatch"));
 expect(calls).toHaveLength(2);expect(calls[0]?.[0]).toBe(calls[1]?.[0]);
});
it("does not fabricate queue counts when Redis is disabled",async()=>{
 vi.mocked(api).mockResolvedValueOnce({...stats,availability:"disabled"});const view=mount(["jobs.read","jobs.dispatch"]);
 await waitFor(()=>expect(view.getByText(/Redis is not configured/)).toBeTruthy());
 expect(view.getByLabelText("waiting jobs").textContent).toBe("—");expect((view.getByRole("button",{name:"Dispatch sync job"}) as HTMLButtonElement).disabled).toBe(true);
});
it("aborts telemetry reads on unmount",()=>{
 let signal:AbortSignal|undefined;vi.mocked(api).mockImplementationOnce((_path,options)=>{signal=options?.signal as AbortSignal;return new Promise(()=>{});});
 const view=mount();expect(signal?.aborted).toBe(false);view.unmount();expect(signal?.aborted).toBe(true);
});
it("fails closed for malformed telemetry and offers explicit retry",async()=>{
 vi.mocked(api).mockResolvedValueOnce({counts:{waiting:"many"},recent:[],availability:"available"}).mockResolvedValueOnce(stats);
 const view=mount();await waitFor(()=>expect(view.getByRole("alert").textContent).toContain("Unable to load"));
 fireEvent.click(view.getByRole("button",{name:"Retry"}));await waitFor(()=>expect(view.getByText("maintenance.sync")).toBeTruthy());
});
