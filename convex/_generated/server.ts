/* Local bindings; overwritten by Convex code generation. */
import {
  queryGeneric,
  mutationGeneric,
  actionGeneric,
  internalActionGeneric,
  internalMutationGeneric,
  internalQueryGeneric,
  httpActionGeneric,
} from "convex/server";
import type {
  QueryBuilder,
  MutationBuilder,
  ActionBuilder,
  GenericQueryCtx,
  GenericMutationCtx,
  DataModelFromSchemaDefinition,
} from "convex/server";
import type schema from "../schema";
export type DataModel = DataModelFromSchemaDefinition<typeof schema>;
export type QueryCtx = GenericQueryCtx<DataModel>;
export type MutationCtx = GenericMutationCtx<DataModel>;
export const query: QueryBuilder<DataModel, "public"> = queryGeneric;
export const mutation: MutationBuilder<DataModel, "public"> = mutationGeneric;
export const action: ActionBuilder<DataModel, "public"> = actionGeneric;
export const internalMutation: MutationBuilder<DataModel, "internal"> =
  internalMutationGeneric;
export const internalQuery: QueryBuilder<DataModel, "internal"> =
  internalQueryGeneric;
export const internalAction: ActionBuilder<DataModel, "internal"> =
  internalActionGeneric;
export const httpAction = httpActionGeneric;
