import { describe, expect, it, vi } from "vitest";
import { AdminResourcesResolver } from "./admin-resources.resolver";

describe("AdminResourcesResolver", () => {
  it("maps GraphQL filter input to REST-style filter query keys", async () => {
    const adminResources = {
      list: vi.fn().mockResolvedValue({ data: [], meta: { page: 1, limit: 20, total: 0, pages: 1 } })
    };
    const resolver = new AdminResourcesResolver(adminResources as never);
    const user = { id: "u1", permissions: ["*"] };

    await resolver.adminResourceList(
      {
        name: "posts",
        page: 2,
        limit: 15,
        search: "hello",
        sort: "createdAt:desc",
        locale: "en",
        filter: {
          status: { eq: "published" },
          views: { gte: 10, lte: 100 },
          authorId: "u1"
        }
      },
      { req: { user } } as never
    );

    expect(adminResources.list).toHaveBeenCalledWith(
      "posts",
      {
        page: 2,
        limit: 15,
        search: "hello",
        sort: "createdAt:desc",
        locale: "en",
        "filter[status][eq]": "published",
        "filter[views][gte]": 10,
        "filter[views][lte]": 100,
        "filter[authorId]": "u1"
      },
      user
    );
  });
});

describe("GraphQL filter boundaries",()=>{
  it("keeps explicit in arrays and rejects malformed key shapes and empty operators",()=>{
    const list=vi.fn().mockResolvedValue({});
    const resolver=new AdminResourcesResolver({list} as never);
    const ctx={req:{user:{id:"u1",permissions:["*"]}}} as never;
    resolver.adminResourceList({name:"posts",filter:{status:["draft","published"]}},ctx);
    expect(list).toHaveBeenCalledWith("posts",expect.objectContaining({"filter[status][in]":["draft","published"]}),expect.anything());
    list.mockClear();
    for(const filter of [[], "bad", {"status][eq":"draft"}, {status:{}}, {status:{"eq][x":"draft"}}, Object.fromEntries(Array.from({length:33},(_,i)=>["field"+i,"x"]))])expect(()=>resolver.adminResourceList({name:"posts",filter},ctx)).toThrow();
    expect(list).not.toHaveBeenCalled();
  });
});
