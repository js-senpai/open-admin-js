// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ResourceForm } from "./resource-form";
import { api, type ResourceMeta } from "../lib/api";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("../lib/api", () => ({ api: vi.fn() }));
const resource: ResourceMeta = { name: "posts", label: "Posts", permissions: { create: "posts.create", update: "posts.update" }, fields: { title: { type: "text", required: true }, metadata: { type: "json" } } };
afterEach(() => { cleanup(); vi.resetAllMocks(); });
it("does not submit invalid JSON and focuses the first invalid field", async () => {
  const view = render(<ResourceForm resource={resource} mode="create" />);
  fireEvent.change(view.getByLabelText(/title/i), { target: { value: "Post" } });
  fireEvent.change(view.getByLabelText(/metadata/i), { target: { value: "{" } });
  fireEvent.click(view.getByRole("button", { name: "Save changes" }));
  await waitFor(() => expect(view.getByRole("alert").textContent).toContain("validation"));
  expect(api).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(view.getByLabelText(/metadata/i));
});
it("keeps an in-flight submit single-flight", async () => {
  let finish!: (value: unknown) => void;
  vi.mocked(api).mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  const view = render(<ResourceForm resource={resource} mode="create" />);
  fireEvent.change(view.getByLabelText(/title/i), { target: { value: "Post" } });
  const form = view.getByRole("button", { name: "Save changes" }).closest("form")!;
  fireEvent.submit(form); fireEvent.submit(form);
  expect(api).toHaveBeenCalledTimes(1);
  finish({ id: "1" });
  await waitFor(() => expect(view.getByRole("button", { name: "Save changes" })).toBeTruthy());
});
it("does not enable edit before record data is available", () => {
  const view = render(<ResourceForm resource={resource} mode="edit" recordId="1" initialData={null} />);
  expect((view.getByRole("button", { name: "Save changes" }) as HTMLButtonElement).disabled).toBe(true);
  expect(api).not.toHaveBeenCalled();
});

it("shows server validation for visible fields and retains entered values", async () => {
  vi.mocked(api).mockRejectedValue(Object.assign(new Error("Validation failed"), { fieldErrors: { title: ["Already exists"], hidden: ["Hidden issue"] } }));
  const view = render(<ResourceForm resource={resource} mode="create" />);
  const title = view.getByLabelText(/title/i) as HTMLInputElement;
  fireEvent.change(title, { target: { value: "Existing" } });
  fireEvent.click(view.getByRole("button", { name: "Save changes" }));
  await waitFor(() => expect(view.getByText("Already exists")).toBeTruthy());
  expect(title.value).toBe("Existing");
  expect(title.getAttribute("aria-invalid")).toBe("true");
  expect(document.activeElement).toBe(title);
  expect(view.queryByText("Hidden issue")).toBeNull();
});

const withRelation: ResourceMeta = { ...resource, fields: { categoryId: { type: "relation", label: "Category", resource: "categories" } } };
it("bounds relation searches and ignores superseded results", async () => {
  let finish!: (value: unknown) => void;
  vi.mocked(api).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  vi.mocked(api).mockResolvedValueOnce({ data: [{ id: "new", name: "Fresh result" }] }).mockResolvedValueOnce({ name: "Fresh result" });
  const view = render(<ResourceForm resource={withRelation} mode="create" />);
  fireEvent.click(view.getByLabelText("Category"));
  await waitFor(() => expect(api).toHaveBeenCalledTimes(1));
  expect(vi.mocked(api).mock.calls[0]?.[0]).toContain("limit=20");
  const firstSignal = vi.mocked(api).mock.calls[0]?.[1]?.signal;
  fireEvent.change(view.getByRole("searchbox"), { target: { value: "fresh" } });
  await waitFor(() => expect(view.getByRole("button", { name: "Fresh result" })).toBeTruthy());
  expect(firstSignal?.aborted).toBe(true);
  expect(vi.mocked(api).mock.calls[1]?.[0]).toContain("limit=20&search=fresh");
  await act(async () => { finish({ data: [{ id: "old", name: "Stale result" }] }); });
  expect(view.queryByText("Stale result")).toBeNull();
  fireEvent.click(view.getByRole("button", { name: "Fresh result" }));
  expect(view.queryByRole("searchbox")).toBeNull();
  expect(document.activeElement).toBe(view.getByLabelText("Category"));
});
it("distinguishes relation failures from empty results and retries", async () => {
  vi.mocked(api).mockRejectedValueOnce(new Error("Unavailable")).mockResolvedValueOnce({ data: [] });
  const view = render(<ResourceForm resource={withRelation} mode="create" />);
  fireEvent.click(view.getByLabelText("Category"));
  await waitFor(() => expect(view.getByText("Could not load records.")).toBeTruthy());
  expect(view.queryByText("No records found")).toBeNull();
  fireEvent.click(view.getByRole("button", { name: "Retry" }));
  await waitFor(() => expect(view.getByText("No records found")).toBeTruthy());
  fireEvent.keyDown(view.getByRole("searchbox"), { key: "Escape" });
  expect(view.queryByRole("searchbox")).toBeNull();
  expect(document.activeElement).toBe(view.getByLabelText("Category"));
});
it("clears a selected relation using a separate native button", async () => {
  vi.mocked(api).mockResolvedValueOnce({ data: [{ id: "one", name: "First" }] }).mockResolvedValueOnce({ name: "First" });
  const view = render(<ResourceForm resource={withRelation} mode="create" />);
  fireEvent.click(view.getByLabelText("Category"));
  await waitFor(() => expect(view.getByRole("button", { name: "First" })).toBeTruthy());
  fireEvent.click(view.getByRole("button", { name: "First" }));
  const clear = view.getByRole("button", { name: "Clear Category" });
  expect(clear.closest("button")).toBe(clear);
  expect(clear.parentElement?.closest("button")).toBeNull();
  fireEvent.click(clear);
  expect(view.getByLabelText("Category").textContent).toContain("Select Category");
  expect(view.queryByRole("button", { name: "Clear Category" })).toBeNull();
});
