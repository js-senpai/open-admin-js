// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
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
