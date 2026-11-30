// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ResourcePage from "../app/resources/[resource]/page";
import { api, type ResourceMeta } from "../lib/api";
import { ResourceAccessContext } from "./resource-access-context";
import type { ResourceFilter } from "../lib/resource-list-query";
const grants = vi.hoisted(() => ({value:["*"]}));
const params = vi.hoisted(() => ({ resource: "posts" }));
vi.mock("next/navigation", () => ({ useParams: () => params }));
vi.mock("./app-shell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <ResourceAccessContext.Provider value={{grants:grants.value,loading:false}}>{children}</ResourceAccessContext.Provider> }));
vi.mock("./resource-table", () => ({ ResourceTable: (props: { resource: ResourceMeta; rows: Record<string, unknown>[]; search: string; loading: boolean; error?: string; onSearchChange: (value: string) => void; onPageChange: (page: number) => void; onRefresh: () => void; onFiltersChange: (filters: ResourceFilter[]) => void; onPageSizeChange: (size: number) => void }) => <div><input aria-label="Search" value={props.search} onChange={e => props.onSearchChange(e.target.value)} /><button onClick={() => props.onPageChange(2)}>Page 2</button><button onClick={props.onRefresh}>Refresh</button><button onClick={() => props.onFiltersChange([{field:"title",op:"contains",value:"A&B"}])}>Apply filter</button><button onClick={() => props.onPageSizeChange(50)}>Size 50</button><div data-testid="grants">{Object.keys(props.resource.permissions).join(",")}</div><div data-testid="rows">{props.rows.map(row => String(row.title)).join(",")}</div><div data-testid="loading">{String(props.loading)}</div>{props.error}</div> }));
vi.mock("../lib/api", () => ({ api: vi.fn() }));
const meta: ResourceMeta = { name: "posts", label: "Posts", fields: {title:{type:"text",filterable:true}}, permissions: {} };
const result = (title: string, page = 1) => ({ data: [{ id: title, title }], meta: { page, limit: 20, total: 40, pages: 2 } });
afterEach(() => { cleanup(); vi.resetAllMocks(); params.resource = "posts"; grants.value=["*"]; });
it("waits for metadata and discards superseded list responses, resets page atomically", async () => {
  let late!: (value: unknown) => void;
  vi.mocked(api).mockResolvedValueOnce([meta]).mockResolvedValueOnce(result("first")).mockImplementationOnce(() => new Promise(resolve => { late = resolve; })).mockResolvedValueOnce(result("fresh"));
  const view = render(<ResourcePage />);
  await waitFor(() => expect(view.getByTestId("rows").textContent).toBe("first"));
  fireEvent.click(view.getByRole("button", { name: "Page 2" }));
  await waitFor(() => expect(api).toHaveBeenCalledTimes(3));
  const signal = vi.mocked(api).mock.calls[2]?.[1]?.signal;
  fireEvent.change(view.getByLabelText("Search"), { target: { value: "new" } });
  expect(view.getByTestId("rows").textContent).toBe("");
  await waitFor(() => expect(view.getByTestId("rows").textContent).toBe("fresh"));
  expect(signal?.aborted).toBe(true);
  expect(vi.mocked(api).mock.calls[3]?.[0]).toContain("page=1&limit=20&search=new");
  await act(async () => { late(result("stale", 2)); });
  expect(view.getByTestId("rows").textContent).toBe("fresh");
});
it("reports metadata failure and retries before requesting rows", async () => {
  vi.mocked(api).mockRejectedValueOnce(new Error("Metadata failed")).mockResolvedValueOnce([meta]).mockResolvedValueOnce(result("restored"));
  const view = render(<ResourcePage />);
  await waitFor(() => expect(view.getByRole("alert").textContent).toContain("Metadata failed"));
  expect(api).toHaveBeenCalledTimes(1);
  fireEvent.click(view.getByRole("button", { name: "Retry" }));
  await waitFor(() => expect(view.getByTestId("rows").textContent).toBe("restored"));
});
it("never requests records for a missing resource", async () => {
  vi.mocked(api).mockResolvedValueOnce([]);
  const view = render(<ResourcePage />);
  await waitFor(() => expect(view.getByRole("alert").textContent).toContain("Resource not found"));
  expect(api).toHaveBeenCalledTimes(1);
});

it("does not reuse a previous query result when returning to that query", async () => {
  let finish!: (value: unknown) => void;
  vi.mocked(api).mockResolvedValueOnce([meta]).mockResolvedValueOnce(result("initial")).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const view = render(<ResourcePage />);
  await waitFor(() => expect(view.getByTestId("rows").textContent).toBe("initial"));
  fireEvent.change(view.getByLabelText("Search"), { target: { value: "other" } });
  fireEvent.change(view.getByLabelText("Search"), { target: { value: "" } });
  expect(view.getByTestId("rows").textContent).toBe("");
  await waitFor(() => expect(api).toHaveBeenCalledTimes(3));
  await act(async () => { finish(result("reloaded")); });
  expect(view.getByTestId("rows").textContent).toBe("reloaded");
});

it("resets page for filters and page size, and encodes filters with server contract",async()=>{
  vi.mocked(api).mockResolvedValueOnce([meta]).mockResolvedValueOnce(result("first")).mockResolvedValueOnce(result("second",2)).mockResolvedValueOnce(result("filtered")).mockResolvedValueOnce({data:[],meta:{page:1,limit:50,total:0,pages:1}});
  const view=render(<ResourcePage/>);
  await waitFor(()=>expect(view.getByTestId("rows").textContent).toBe("first"));
  fireEvent.click(view.getByRole("button",{name:"Page 2"}));
  await waitFor(()=>expect(view.getByTestId("rows").textContent).toBe("second"));
  fireEvent.click(view.getByRole("button",{name:"Apply filter"}));
  await waitFor(()=>expect(view.getByTestId("rows").textContent).toBe("filtered"));
  let qs=new URLSearchParams(vi.mocked(api).mock.calls[3]?.[0].split("?")[1]);
  expect(qs.get("page")).toBe("1");
  expect(qs.get("filter[title][contains]")).toBe("A&B");
  fireEvent.click(view.getByRole("button",{name:"Size 50"}));
  await waitFor(()=>expect(api).toHaveBeenCalledTimes(5));
  qs=new URLSearchParams(vi.mocked(api).mock.calls[4]?.[0].split("?")[1]);
  expect(qs.get("page")).toBe("1");
  expect(qs.get("limit")).toBe("50");
  expect(qs.get("filter[title][contains]")).toBe("A&B");
});
it("recovers once when the requested page no longer exists",async()=>{
  vi.mocked(api).mockResolvedValueOnce([meta]).mockResolvedValueOnce(result("first")).mockResolvedValueOnce({data:[],meta:{page:2,limit:20,total:1,pages:1}}).mockResolvedValueOnce({data:[{title:"last"}],meta:{page:1,limit:20,total:1,pages:1}});
  const view=render(<ResourcePage/>);
  await waitFor(()=>expect(view.getByTestId("rows").textContent).toBe("first"));
  fireEvent.click(view.getByRole("button",{name:"Page 2"}));
  await waitFor(()=>expect(view.getByTestId("rows").textContent).toBe("last"));
  expect(api).toHaveBeenCalledTimes(4);
  expect(vi.mocked(api).mock.calls[3]?.[0]).toContain("page=1&limit=20");
});

it("passes only effective session grants to the resource table",async()=>{
 grants.value=["posts.read"];
 vi.mocked(api).mockResolvedValueOnce([{...meta,permissions:{read:"posts.read",update:"posts.update",delete:"posts.delete",create:"posts.create"}}]).mockResolvedValueOnce(result("first"));
 const view=render(<ResourcePage/>);
 await waitFor(()=>expect(view.getByTestId("rows").textContent).toBe("first"));
 expect(view.getByTestId("grants").textContent).toBe("read");
});
