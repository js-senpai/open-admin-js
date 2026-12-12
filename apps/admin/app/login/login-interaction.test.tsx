// @vitest-environment jsdom
import React from "react";
import {act,cleanup,fireEvent,render,waitFor} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import LoginPage from "./page";
const push=vi.hoisted(()=>vi.fn());
vi.mock("next/navigation",()=>({useRouter:()=>({push})}));
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.resetAllMocks();history.replaceState(null,"","/");});
function fixture(){const fetcher=vi.fn<typeof fetch>();vi.stubGlobal("fetch",fetcher);return fetcher;}
function submit(view:ReturnType<typeof render>){
  fireEvent.change(view.getByLabelText("Email address"),{target:{value:"fixture@example.test"}});
  fireEvent.change(view.getByLabelText("Password"),{target:{value:"fixture-password"}});
  fireEvent.submit(view.getByLabelText("Email address").closest("form")!);
}
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status});
it("hides SSO on non-success and redacts login failure",async()=>{
  const f=fixture();f.mockResolvedValueOnce(json({enabled:true},503)).mockResolvedValueOnce(json({message:"private upstream detail"},500));
  const view=render(<LoginPage/>);submit(view);
  await waitFor(()=>expect(view.getByRole("alert").textContent).toContain("temporarily unavailable"));
  expect(view.queryByText("private upstream detail")).toBeNull();
  expect(view.queryByRole("link",{name:"Sign in with SSO"})).toBeNull();
  expect(push).not.toHaveBeenCalled();
});
it("prevents duplicate submission and rejects malformed successful response",async()=>{
  const f=fixture();let resolve!:(value:Response)=>void;
  f.mockResolvedValueOnce(json({enabled:false})).mockImplementationOnce(()=>new Promise(r=>{resolve=r;}));
  const view=render(<LoginPage/>);submit(view);submit(view);
  expect(f.mock.calls.filter(([url])=>url==="/api/auth/login")).toHaveLength(1);
  await act(async()=>resolve(json({ok:false})));
  expect(view.getByRole("alert").textContent).toContain("temporarily unavailable");
  expect(push).not.toHaveBeenCalled();
});
it("supports explicit retry after rate limit and navigates only to a safe destination",async()=>{
  history.replaceState(null,"","/login?next="+encodeURIComponent("/\\evil.test"));
  const f=fixture();f.mockResolvedValueOnce(json({enabled:false})).mockResolvedValueOnce(json({},429)).mockResolvedValueOnce(json({ok:true}));
  const view=render(<LoginPage/>);submit(view);
  await waitFor(()=>expect(view.getByRole("alert").textContent).toContain("Too many"));
  submit(view);
  await waitFor(()=>expect(push).toHaveBeenCalledWith("/dashboard"));
  const calls=f.mock.calls.filter(([url])=>url==="/api/auth/login");
  expect(calls).toHaveLength(2);
  expect(JSON.parse(String(calls[1]?.[1]?.body))).toEqual({email:"fixture@example.test",password:"fixture-password",realm:"admin"});
});
it("aborts optional SSO discovery on unmount",()=>{
  const f=fixture();f.mockImplementationOnce(()=>new Promise(()=>{}));
  const view=render(<LoginPage/>);const signal=f.mock.calls[0]?.[1]?.signal;
  expect(signal?.aborted).toBe(false);view.unmount();expect(signal?.aborted).toBe(true);
});

it("uses POST even before hydration and exposes SSO only when explicitly enabled",async()=>{
  const f=fixture();f.mockResolvedValueOnce(json({enabled:true})).mockResolvedValueOnce(json({},401));
  const view=render(<LoginPage/>);
  const form=view.getByLabelText("Email address").closest("form")!;
  expect(form.getAttribute("method")).toBe("post");
  expect(form.getAttribute("action")).toBe("/api/auth/login");
  await waitFor(()=>expect(view.getByRole("link",{name:"Sign in with SSO"}).getAttribute("href")).toBe("/api/auth/oidc/start"));
  submit(view);
  await waitFor(()=>expect(view.getByRole("alert").textContent).toContain("Invalid email or password"));
  expect((view.getByLabelText("Password") as HTMLInputElement).value).toBe("");
  expect((view.getByLabelText("Email address") as HTMLInputElement).value).toBe("fixture@example.test");
});
