import { describe, expect, it } from "vitest";
import { CaslAbilityFactory } from "./casl-ability.factory";

describe("CaslAbilityFactory", () => {
  const factory = new CaslAbilityFactory();

  it("maps dotted permissions to CASL rules", () => {
    const ability = factory.createForUser({ permissions: ["posts.read", "users.update"] });
    expect(ability.can("read", "posts")).toBe(true);
    expect(ability.can("update", "users")).toBe(true);
    expect(ability.can("delete", "posts")).toBe(false);
  });

  it("uses the last dot for namespaced slugs", () => {
    const ability = factory.createForUser({ permissions: ["public.orders.read_own"] });
    expect(ability.can("read_own", "public.orders")).toBe(true);
    expect(ability.can("create", "public.orders")).toBe(false);
    expect(ability.can("manage", "public.orders")).toBe(false);
  });

  it("grants manage all for star permission", () => {
    const ability = factory.createForUser({ permissions: ["*"] });
    expect(ability.can("manage", "all")).toBe(true);
  });

  it("keeps custom actions exact without implicitly granting manage", () => {
    const ability = factory.createForUser({ permissions: ["reports.export", "jobs.manage", "all.read"] });
    expect(ability.can("export", "reports")).toBe(true);
    expect(ability.can("manage", "reports")).toBe(false);
    expect(ability.can("read", "reports")).toBe(false);
    expect(ability.can("dispatch", "jobs")).toBe(false);
  });

  it("ignores malformed permission strings", () => {
    const ability = factory.createForUser({ permissions: ["noparts", ".", "ok.read"] });
    expect(ability.can("read", "ok")).toBe(true);
  });
});
