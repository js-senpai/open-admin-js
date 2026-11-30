// @vitest-environment jsdom
import React from "react";
import {act, cleanup, fireEvent, render, waitFor} from "@testing-library/react";
import {afterEach, expect, it, vi} from "vitest";
import ProfilePage from "./page";
import {api} from "../../lib/api";

const replace=vi.hoisted(()=>vi.fn());
vi.mock("next/navigation",()=>({useRouter:()=>({replace})}));
vi.mock("../../components/app-shell",()=>({AppShell:({children}:{children:React.ReactNode})=><>{children}</>}));
vi.mock("../../lib/api",()=>({api:vi.fn()}));
const profile={id:"user-1",email:"fixture@example.test",name:"Fixture",roles:[],permissions:[]};
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.resetAllMocks();});

it("renders distinct loading and empty grants states",async()=>{
  let resolve!:(value:unknown)=>void;
  vi.mocked(api).mockImplementationOnce(()=>new Promise(r=>{resolve=r;}));
  const view=render(<ProfilePage/>);
  expect(view.getByRole("status").textContent).toContain("Loading profile");
  await act(async()=>resolve(profile));
  expect(view.getAllByText(profile.email).length).toBeGreaterThan(0);
  expect(view.getByText("No roles assigned.")).toBeTruthy();
  expect(view.getByText("No permissions assigned.")).toBeTruthy();
});

it("rejects malformed metadata and retries without rendering raw errors",async()=>{
  vi.mocked(api).mockResolvedValueOnce({...profile,permissions:[null]}).mockRejectedValueOnce(new Error("private upstream detail")).mockResolvedValueOnce(profile);
  const view=render(<ProfilePage/>);
  await waitFor(()=>expect(view.getByRole("alert")).toBeTruthy());
  expect(view.queryByText(profile.email)).toBeNull();
  fireEvent.click(view.getByRole("button",{name:"Retry profile"}));
  await waitFor(()=>expect(view.getByRole("alert")).toBeTruthy());
  expect(view.queryByText("private upstream detail")).toBeNull();
  fireEvent.click(view.getByRole("button",{name:"Retry profile"}));
  await waitFor(()=>expect(view.getAllByText(profile.email).length).toBeGreaterThan(0));
});

it("aborts a pending profile read on unmount",()=>{
  vi.mocked(api).mockImplementationOnce(()=>new Promise(()=>{}));
  const view=render(<ProfilePage/>);
  const signal=vi.mocked(api).mock.calls[0]?.[1]?.signal;
  expect(signal?.aborted).toBe(false);
  view.unmount();
  expect(signal?.aborted).toBe(true);
});

it("keeps sign out retryable on failure and uses only the BFF logout contract",async()=>{
  vi.mocked(api).mockResolvedValueOnce(profile).mockRejectedValueOnce(new Error("private upstream detail")).mockResolvedValueOnce({ok:true});
  const view=render(<ProfilePage/>);
  await waitFor(()=>expect(view.getAllByText(profile.email).length).toBeGreaterThan(0));
  fireEvent.click(view.getByRole("button",{name:"Sign out"}));
  await waitFor(()=>expect(view.getByRole("alert").textContent).toContain("Unable to sign out"));
  expect(replace).not.toHaveBeenCalled();
  expect(view.queryByText("private upstream detail")).toBeNull();
  fireEvent.click(view.getByRole("button",{name:"Sign out"}));
  await waitFor(()=>expect(replace).toHaveBeenCalledWith("/login"));
  expect(vi.mocked(api).mock.calls.filter(([path])=>path==="/auth/logout")).toEqual([["/auth/logout",{method:"POST"}],["/auth/logout",{method:"POST"}]]);
});

it("does not duplicate sign out or let blocked legacy storage prevent navigation",async()=>{
  let resolve!:(value:unknown)=>void;
  vi.mocked(api).mockResolvedValueOnce(profile).mockImplementationOnce(()=>new Promise(r=>{resolve=r;}));
  vi.spyOn(Storage.prototype,"removeItem").mockImplementation(()=>{throw new Error("blocked");});
  const view=render(<ProfilePage/>);
  await waitFor(()=>expect(view.getAllByText(profile.email).length).toBeGreaterThan(0));
  const button=view.getByRole("button",{name:"Sign out"});
  fireEvent.click(button);fireEvent.click(button);
  expect(vi.mocked(api).mock.calls.filter(([path])=>path==="/auth/logout")).toHaveLength(1);
  await act(async()=>resolve({ok:true}));
  expect(replace).toHaveBeenCalledWith("/login");
});
