// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import EditResourcePage from "../app/resources/[resource]/[id]/edit/page";
import CreateResourcePage from "../app/resources/[resource]/create/page";
import { api, type ResourceMeta } from "../lib/api";
import { ResourceAccessContext } from "./resource-access-context";

const grants = vi.hoisted(() => ({value:["*"]}));
const params = vi.hoisted(() => ({ resource: "posts", id: "old" }));
vi.mock("next/navigation", () => ({ useParams: () => params }));
vi.mock("./app-shell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <ResourceAccessContext.Provider value={{grants:grants.value,loading:false}}>{children}</ResourceAccessContext.Provider> }));
vi.mock("./resource-form", () => ({ ResourceForm: ({ resource, initialData }: { resource: ResourceMeta; initialData?: Record<string, unknown> }) => <div data-testid="form">{resource.name}:{String(initialData?.title ?? "create")}</div> }));
vi.mock("../lib/api", () => ({ api: vi.fn() }));
const meta: ResourceMeta = { name: "posts", label: "Posts", permissions: {create:"posts.create",update:"posts.update"}, fields: {} };
afterEach(() => { cleanup(); vi.resetAllMocks(); params.resource = "posts"; params.id = "old"; grants.value=["*"]; });
it("ignores a late edit record from the previous route", async () => {
  let release!: (record: Record<string, unknown>) => void;
  const old = new Promise<Record<string, unknown>>(resolve => { release = resolve; });
  vi.mocked(api).mockResolvedValueOnce([meta]).mockReturnValueOnce(old).mockResolvedValueOnce([meta]).mockResolvedValueOnce({ title: "new record" });
  const view = render(<EditResourcePage />);
  await waitFor(() => expect(api).toHaveBeenCalledTimes(2));
  expect(view.queryByTestId("form")).toBeNull();
  const oldSignal = vi.mocked(api).mock.calls[1]?.[1]?.signal;
  params.id = "new";
  view.rerender(<EditResourcePage />);
  await waitFor(() => expect(view.getByTestId("form").textContent).toBe("posts:new record"));
  expect(oldSignal?.aborted).toBe(true);
  await act(async () => { release({ title: "old record" }); });
  expect(view.getByTestId("form").textContent).toBe("posts:new record");
});
it("shows edit read failure and retries without a blank form", async () => {
  vi.mocked(api).mockResolvedValueOnce([meta]).mockRejectedValueOnce(new Error("Read failed")).mockResolvedValueOnce([meta]).mockResolvedValueOnce({ title: "restored" });
  const view = render(<EditResourcePage />);
  await waitFor(() => expect(view.getByRole("alert").textContent).toContain("Read failed"));
  expect(view.queryByTestId("form")).toBeNull();
  fireEvent.click(view.getByRole("button", { name: "Retry" }));
  await waitFor(() => expect(view.getByTestId("form").textContent).toBe("posts:restored"));
});
it("does not show a previous resource on create navigation", async () => {
  vi.mocked(api).mockResolvedValueOnce([meta]).mockResolvedValueOnce([meta]);
  const view = render(<CreateResourcePage />);
  await waitFor(() => expect(view.getByTestId("form").textContent).toBe("posts:create"));
  params.resource = "unknown";
  view.rerender(<CreateResourcePage />);
  expect(view.queryByTestId("form")).toBeNull();
  await waitFor(() => expect(view.getByRole("alert").textContent).toContain("Resource not found"));
});

it("denies direct create and edit routes without declared granted operation",async()=>{
  grants.value=["posts.read"];
  vi.mocked(api).mockResolvedValueOnce([meta]);
  const create=render(<CreateResourcePage/>);
  await waitFor(()=>expect(create.getByRole("alert").textContent).toContain("permission"));
  expect(create.queryByTestId("form")).toBeNull();
  create.unmount();
  vi.mocked(api).mockResolvedValueOnce([meta]).mockResolvedValueOnce({title:"Read only"});
  const edit=render(<EditResourcePage/>);
  await waitFor(()=>expect(edit.getByRole("alert").textContent).toContain("permission"));
  expect(edit.queryByTestId("form")).toBeNull();
});
