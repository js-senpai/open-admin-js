// @vitest-environment jsdom
import React from "react";
import {cleanup, fireEvent, render} from "@testing-library/react";
import {afterEach, expect, it, vi} from "vitest";
import {ResourceFilters} from "./resource-filters";
import type {ResourceMeta} from "../lib/api";
const resource: ResourceMeta={name:"posts",label:"Posts",permissions:{},fields:{title:{type:"text",filterable:true},count:{type:"number",filterable:true},active:{type:"boolean",filterable:true},secret:{type:"text",filterable:true,sensitive:true}}};
afterEach(cleanup);
it("adds typed filters only on explicit apply, and excludes sensitive fields",()=>{
  const onChange=vi.fn();
  const view=render(<ResourceFilters resource={resource} filters={[]} onChange={onChange}/>);
  fireEvent.click(view.getByRole("button",{name:"Filters"}));
  expect(view.queryByRole("option",{name:"secret"})).toBeNull();
  fireEvent.change(view.getByLabelText("Filter field"),{target:{value:"active"}});
  fireEvent.change(view.getByLabelText("Filter value"),{target:{value:"false"}});
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.click(view.getByRole("button",{name:"Apply filter"}));
  expect(onChange).toHaveBeenCalledWith([{field:"active",op:"eq",value:"false"}]);
});
it("rejects invalid and duplicate filters and supports remove/reset",()=>{
  const onChange=vi.fn(), filters=[{field:"count",op:"eq" as const,value:"0"}];
  const view=render(<ResourceFilters resource={resource} filters={filters} onChange={onChange}/>);
  fireEvent.click(view.getByRole("button",{name:"Filters"}));
  fireEvent.change(view.getByLabelText("Filter field"),{target:{value:"count"}});
  fireEvent.change(view.getByLabelText("Filter value"),{target:{value:"0"}});
  fireEvent.click(view.getByRole("button",{name:"Apply filter"}));
  expect(view.getByRole("alert").textContent).toContain("already");
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.click(view.getByRole("button",{name:"Remove count Equals 0"}));
  expect(onChange).toHaveBeenLastCalledWith([]);
  fireEvent.click(view.getByRole("button",{name:"Clear filters"}));
  expect(onChange).toHaveBeenLastCalledWith([]);
});
