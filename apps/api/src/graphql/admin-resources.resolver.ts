import { BadRequestException, Inject, UseGuards } from "@nestjs/common";
import { Args, Context, Query, Resolver } from "@nestjs/graphql";
import { GraphQLJSON } from "graphql-scalars";
import { AdminResourceService } from "../admin/admin-resource.service";
import { AuthGuard } from "../common/auth.guard";
import type { RequestUser } from "../common/auth.guard";
import { RequireAuthRealm } from "../common/auth-realm.decorator";
import { resources } from "../resources/registry";
import { AdminResourceListArgs, AdminResourceRecordArgs } from "./admin-resources.args";
import { RESOURCE_QUERY_LIMITS } from "../admin/resource-query";
import { ensureGqlParamTypes } from "./ensure-gql-paramtypes";

type GqlAuthContext = { req: { user: RequestUser } };

@Resolver()
@UseGuards(AuthGuard)
@RequireAuthRealm("admin")
export class AdminResourcesResolver {
  constructor(@Inject(AdminResourceService) private readonly adminResources: AdminResourceService) {}

  private flattenFilters(input: unknown): Record<string, unknown> {
    if (input === undefined || input === null) return {};
    const invalid = (): never => { throw new BadRequestException({message:"Invalid GraphQL filter",code:"FILTER_INVALID"}); };
    if (typeof input !== "object" || Array.isArray(input)) return invalid();
    const out: Record<string, unknown> = {};
    let count = 0;
    const add=(field:string,op:string,value:unknown)=>{
      if (++count > RESOURCE_QUERY_LIMITS.filters || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(op) || field.length+op.length+10>256) invalid();
      out[op==="eq" ? "filter["+field+"][eq]" : "filter["+field+"]["+op+"]"]=value;
    };
    for (const [field,raw] of Object.entries(input)) {
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(field)) invalid();
      if (Array.isArray(raw)) { add(field,"in",raw); continue; }
      if (raw===null || typeof raw!=="object") {
        if (++count > RESOURCE_QUERY_LIMITS.filters || field.length+8>256) invalid();
        out["filter["+field+"]"]=raw;
        continue;
      }
      const entries=Object.entries(raw);
      if (!entries.length) invalid();
      for (const [op,value] of entries) add(field,op,value);
    }
    return out;
  }

  @Query(() => [String], { name: "adminRegisteredResourceNames" })
  adminRegisteredResourceNames(@Context() ctx: GqlAuthContext): string[] {
    const user = ctx.req.user;
    return resources
      .filter(
        (r) =>
          Boolean(r.permissions.read) &&
          (user.permissions.includes("*") || user.permissions.includes(r.permissions.read!))
      )
      .map((r) => r.name);
  }

  @Query(() => GraphQLJSON, { name: "adminResourceList", description: "Paginated list (same rules as REST /admin/resources/:name)" })
  adminResourceList(@Args() args: AdminResourceListArgs, @Context() ctx: GqlAuthContext) {
    const { name, page = 1, limit = 20, search, sort, locale, filter } = args;
    const query: Record<string, unknown> = { page, limit, ...this.flattenFilters(filter) };
    if (search) query.search = search;
    if (sort) query.sort = sort;
    if (locale) query.locale = locale;
    return this.adminResources.list(name, query, ctx.req.user);
  }

  @Query(() => GraphQLJSON, { name: "adminResourceRecord" })
  adminResourceRecord(@Args() args: AdminResourceRecordArgs, @Context() ctx: GqlAuthContext) {
    return this.adminResources.get(args.name, args.id, ctx.req.user);
  }
}

ensureGqlParamTypes(AdminResourcesResolver.prototype, "adminRegisteredResourceNames", [Object]);
ensureGqlParamTypes(AdminResourcesResolver.prototype, "adminResourceList", [AdminResourceListArgs, Object]);
ensureGqlParamTypes(AdminResourcesResolver.prototype, "adminResourceRecord", [AdminResourceRecordArgs, Object]);
