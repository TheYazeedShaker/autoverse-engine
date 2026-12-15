// The typed registry of admin actions: one entry per staff RPC that exists today (A4a). Each entry
// names its RPC, the area that RPC checks (app_auth.require_staff), a Zod schema for the input the
// admin sends, and how that input becomes the RPC's arguments.
//
// `args` is typed against DatabaseFunctions (packages/engine-core/src/database.types.ts), the RPCs'
// argument and return types. Rename, add or retype a parameter there and this file stops
// compiling; registry.test.ts checks the same names against the migration's SQL.
//
// The registry is NOT the access control (ADR 0032 item 13): each RPC checks aal2, the role, the
// area, its arguments and the rate limit itself. The area here only labels logs, and must match
// what the RPC checks (the contract test reads app_auth.soft_delete_area and require_staff calls).
import { z } from "zod";
import type {
  DatabaseFunctions,
  SoftDeleteEntity,
} from "../../packages/engine-core/src/database.types.ts";
import type { StaffAccess, StaffArea } from "../shared/auth.ts";

export type RpcName = keyof DatabaseFunctions;
export type RpcArgs<N extends RpcName> = DatabaseFunctions[N]["Args"];

export interface ActionDef<N extends RpcName, S extends z.ZodType> {
  rpc: N;
  /** "w" for a write (the RPC calls take_staff_write), "r" for a read. */
  access: StaffAccess;
  input: S;
  /** The area the RPC checks for this input. */
  area: (input: z.output<S>) => StaffArea;
  /** The RPC's arguments. The trace id goes to every RPC that takes one. */
  args: (input: z.output<S>, traceId: string) => RpcArgs<N>;
  /** What a log line may carry about the input: ids and closed-list values only, never free text. */
  logIds: (input: z.output<S>) => Record<string, string>;
}

function defineAction<N extends RpcName, S extends z.ZodType>(
  def: ActionDef<N, S>,
): ActionDef<N, S> {
  return def;
}

const SOFT_DELETE_ENTITIES = ["brand", "model"] as const satisfies readonly SoftDeleteEntity[];

/** app_auth.soft_delete_area: brands are the clients area, models the catalogue area. */
export const SOFT_DELETE_AREA: Record<SoftDeleteEntity, StaffArea> = {
  brand: "clients",
  model: "catalogue",
};

const entity = z.enum(SOFT_DELETE_ENTITIES, { error: "entity must be brand or model" });

const entityRow = z.strictObject({
  entity,
  id: z.guid({ error: "id must be a UUID" }),
});

/** The markets organisation_brands_market_ck refuses even though they match the pattern. */
export const RESERVED_MARKETS = ["internal", "company", "global"] as const;

const market = z
  .string({ error: "market must be a string or null" })
  .regex(/^[a-z]{2,12}$/, "market must be 2 to 12 lowercase letters (a-z)")
  .refine((value) => !(RESERVED_MARKETS as readonly string[]).includes(value), {
    error: "market must not be internal, company or global",
  });

export const ACTIONS = {
  soft_delete: defineAction({
    rpc: "admin_soft_delete",
    access: "w",
    input: entityRow,
    area: (input) => SOFT_DELETE_AREA[input.entity],
    args: (input, traceId) => ({ p_entity: input.entity, p_id: input.id, p_trace_id: traceId }),
    logIds: (input) => ({ entity: input.entity, id: input.id }),
  }),
  restore: defineAction({
    rpc: "admin_restore",
    access: "w",
    input: entityRow,
    area: (input) => SOFT_DELETE_AREA[input.entity],
    args: (input, traceId) => ({ p_entity: input.entity, p_id: input.id, p_trace_id: traceId }),
    logIds: (input) => ({ entity: input.entity, id: input.id }),
  }),
  set_brand_link_market: defineAction({
    rpc: "admin_set_brand_link_market",
    access: "w",
    input: z.strictObject({
      organisation_id: z.guid({ error: "organisation_id must be a UUID" }),
      brand_id: z
        .string({ error: "brand_id is required" })
        .min(1, "brand_id is required (1 to 200 characters)")
        .max(200, "brand_id is required (1 to 200 characters)"),
      // Required, so a missing key never clears a market by accident: send null to clear it.
      market: market.nullable(),
    }),
    area: () => "clients",
    args: (input, traceId) => ({
      p_organisation_id: input.organisation_id,
      p_brand_id: input.brand_id,
      p_market: input.market,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({ organisation_id: input.organisation_id, brand_id: input.brand_id }),
  }),
  recycle_bin: defineAction({
    rpc: "admin_recycle_bin",
    access: "r",
    input: z.strictObject({ entity }),
    area: (input) => SOFT_DELETE_AREA[input.entity],
    // A read: it takes no trace id argument (the X-Trace-Id header still carries it).
    args: (input) => ({ p_entity: input.entity }),
    logIds: (input) => ({ entity: input.entity }),
  }),
};

export type ActionName = keyof typeof ACTIONS;
export const ACTION_NAMES = Object.keys(ACTIONS) as [ActionName, ...ActionName[]];

/** One validated item, ready to call. */
export interface PreparedCall {
  action: ActionName;
  rpc: RpcName;
  access: StaffAccess;
  area: StaffArea;
  logIds: Record<string, string>;
  args: (traceId: string) => Record<string, unknown>;
}

export type PrepareResult =
  { ok: true; call: PreparedCall } | { ok: false; issues: { path: string; message: string }[] };

/** Validate one item's input against its action's schema. */
export function prepare(action: ActionName, input: unknown, pathPrefix: string): PrepareResult {
  // Each entry is generic in its own schema; widen to the shared shape to dispatch by name.
  const def = ACTIONS[action] as unknown as ActionDef<RpcName, z.ZodType>;
  const parsed = def.input.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((issue) => ({
        path: [pathPrefix, ...issue.path.map(String)].filter(Boolean).join("."),
        message: issue.message,
      })),
    };
  }
  const value = parsed.data;
  return {
    ok: true,
    call: {
      action,
      rpc: def.rpc,
      access: def.access,
      area: def.area(value),
      logIds: def.logIds(value),
      args: (traceId) => def.args(value, traceId) as Record<string, unknown>,
    },
  };
}
