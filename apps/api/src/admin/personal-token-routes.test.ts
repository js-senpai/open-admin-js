import "reflect-metadata";
import {describe,expect,it} from "vitest";
import {AdminController} from "./admin.controller";
import {PERSONAL_API_TOKEN_KEY} from "../common/personal-api-token.decorator";

describe("personal token route opt-in",()=>{
  it("marks only the five intended read handlers, never overview or mutations",()=>{
    const proto=AdminController.prototype;
    const optedIn=Object.getOwnPropertyNames(proto).filter(name=>{
      const handler=Object.getOwnPropertyDescriptor(proto,name)?.value;
      return typeof handler==="function" && Reflect.getOwnMetadata(PERSONAL_API_TOKEN_KEY,handler)===true;
    }).sort();
    expect(optedIn).toEqual(["all","download","get","list","search"]);
    expect(Reflect.getOwnMetadata(PERSONAL_API_TOKEN_KEY,AdminController)).toBeUndefined();
  });
});
