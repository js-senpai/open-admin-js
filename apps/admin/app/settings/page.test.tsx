// @vitest-environment jsdom
import React from "react";
import {cleanup,fireEvent,render} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import SettingsPage from "./page";
import {getUiLocale,setUiLocale} from "../../lib/locale";
vi.mock("../../components/app-shell",()=>({AppShell:({children}:{children:React.ReactNode})=><>{children}</>}));
vi.mock("../../lib/locale",async(importOriginal)=>({...await importOriginal<typeof import("../../lib/locale")>(),getUiLocale:vi.fn(),setUiLocale:vi.fn()}));
afterEach(()=>{cleanup();vi.resetAllMocks();});
it("stages the language and reports failed persistence without reload",()=>{
  vi.mocked(getUiLocale).mockReturnValue("en");vi.mocked(setUiLocale).mockReturnValue(false);
  const view=render(<SettingsPage/>);
  fireEvent.change(view.getByRole("combobox",{name:"Language"}),{target:{value:"ru"}});
  expect(setUiLocale).not.toHaveBeenCalled();
  fireEvent.click(view.getByRole("button",{name:"Apply language"}));
  expect(setUiLocale).toHaveBeenCalledWith("ru");
  expect(view.getByRole("alert").textContent).toContain("Unable to save");
});
it("preserves a plugin locale in the selector and stages a reset",()=>{
  vi.mocked(getUiLocale).mockReturnValue("fr-CA");
  const view=render(<SettingsPage/>);
  expect((view.getByRole("combobox",{name:"Language"}) as HTMLSelectElement).value).toBe("fr-CA");
  fireEvent.click(view.getByRole("button",{name:"Use default language"}));
  expect((view.getByRole("combobox",{name:"Language"}) as HTMLSelectElement).value).toBe("en");
  expect(setUiLocale).not.toHaveBeenCalled();
});
