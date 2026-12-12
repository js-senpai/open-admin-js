// @vitest-environment jsdom
import {afterEach,expect,it,vi} from "vitest";
import {getUiLocale,setUiLocale,registerAndApplyLocale} from "./locale";
afterEach(()=>{vi.restoreAllMocks();localStorage.clear();});
it("persists built-ins and preserves valid plugin locale codes",()=>{
  expect(getUiLocale()).toBe("en");
  expect(setUiLocale("ru")).toBe(true);
  expect(getUiLocale()).toBe("ru");
  registerAndApplyLocale("fr-CA");
  expect(getUiLocale()).toBe("fr-CA");
  expect(setUiLocale("fr")).toBe(false);
});
it("falls back for invalid stored codes and rejects invalid registration",()=>{
  localStorage.setItem("openadminjs.locale","bad / value");
  expect(getUiLocale()).toBe("en");
  registerAndApplyLocale("en-US");
  registerAndApplyLocale("bad / value");
  expect(getUiLocale()).toBe("en-US");
});
it("reports blocked or ineffective storage",()=>{
  vi.spyOn(Storage.prototype,"setItem").mockImplementation(()=>{throw Error("blocked");});
  expect(setUiLocale("ru")).toBe(false);
  vi.mocked(Storage.prototype.setItem).mockImplementation(()=>{});
  expect(setUiLocale("ru")).toBe(false);
  vi.spyOn(Storage.prototype,"getItem").mockImplementation(()=>{throw Error("blocked");});
  expect(getUiLocale()).toBe("en");
});
