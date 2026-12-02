import { ArgsType, Field, Int } from "@nestjs/graphql";
import { GraphQLJSON } from "graphql-scalars";
import { Allow, IsInt, IsNotEmpty, IsOptional, IsString, Min } from "class-validator";
import { ensureGqlFieldTypes } from "./ensure-gql-paramtypes";

@ArgsType()
export class AdminResourceListArgs {
  @Field(() => String)
  @IsString()
  @IsNotEmpty()
  name!: string;

  @Field(() => Int, { nullable: true, defaultValue: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  page?: number;

  @Field(() => Int, { nullable: true, defaultValue: 20 })
  @IsOptional()
  @IsInt()
  @Min(1)
  limit?: number;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  search?: string;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  sort?: string;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  locale?: string;

  @Field(() => GraphQLJSON, { nullable: true })
  @Allow()
  filter?: unknown;
}

@ArgsType()
export class AdminResourceRecordArgs {
  @Field(() => String)
  @IsString()
  @IsNotEmpty()
  name!: string;

  @Field(() => String)
  @IsString()
  @IsNotEmpty()
  id!: string;
}

ensureGqlFieldTypes(AdminResourceListArgs.prototype, {
  name: String,
  page: Number,
  limit: Number,
  search: String,
  sort: String,
  locale: String,
  filter: GraphQLJSON
});
ensureGqlFieldTypes(AdminResourceRecordArgs.prototype, {
  name: String,
  id: String
});
