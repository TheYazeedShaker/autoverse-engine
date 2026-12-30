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
  LeadContactField,
  LeadStatus,
  LeadType,
  SoftDeleteEntity,
  StaffLinkAccess,
  StaffLinkGroup,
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

// A car's and a brand's markets. Every key is required, null for no configurator, so a missing one never
// takes a configurator off a market by accident.
const carId = z.guid({ error: "model_id must be a UUID" });
const brandId = z.guid({ error: "brand_id must be a UUID" });
const country = z
  .string({ error: "market must be a two-letter code" })
  .regex(/^[A-Z]{2}$/, "market must be a two-letter code");
const configurator = (name: string) =>
  z.guid({ error: `${name} must be a UUID or null` }).nullable();

const LEAD_TYPES = [
  "test_drive",
  "quote",
  "contact",
  "whatsapp",
  "reserve",
  "interest",
] as const satisfies readonly LeadType[];
const LEAD_STATUSES = [
  "new",
  "contacted",
  "scheduled",
  "qualified",
  "won",
  "lost",
  "closed",
] as const satisfies readonly LeadStatus[];
const CONTACT_FIELDS = ["phone", "email"] as const satisfies readonly LeadContactField[];

/** The database's own limit (registry.test.ts compares them). */
export const LEAD_NOTE_MAX_LENGTH = 2000;

const leadId = z.guid({ error: "id must be a UUID" });
const leadStatus = z.enum(LEAD_STATUSES, { error: "status is not a lead status" });
const day = (name: string) => z.iso.date({ error: `${name} must be a date (YYYY-MM-DD)` });

/** The database's own limits (registry.test.ts compares them). */
export const LINK_CHECKS_MAX = 100;
export const LINK_LENGTHS = { name: 80, purpose: 200, audience: 80, url: 500 } as const;
const LINK_GROUPS = [
  "send",
  "demos",
  "products",
  "team",
] as const satisfies readonly StaffLinkGroup[];
const LINK_ACCESS = ["open", "password", "sign_in"] as const satisfies readonly StaffLinkAccess[];
const linkId = z.guid({ error: "id must be a UUID" });
const linkSeen = z.iso.datetime({
  offset: true,
  error: "expected_updated_at must be the time the read gave",
});
const linkWords = (name: keyof typeof LINK_LENGTHS) => {
  const says = `${name} must be 1 to ${LINK_LENGTHS[name]} characters`;
  return z.string({ error: says }).trim().min(1, says).max(LINK_LENGTHS[name], says);
};
/** As the database: https, a website's name, and no port, user or number for a host. */
const linkUrl = linkWords("url").regex(
  /^https:\/\/([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}([/?#]\S*)?$/i,
  "url must start with https:// and a website's name",
);

export const ACTIONS = {
  // The links we hand out. An address or a word of one is never logged: it can be for some roles only.
  save_staff_link: defineAction({
    rpc: "admin_save_staff_link",
    access: "w",
    // Every field is required, null where it says so, so a missing key never clears one by accident.
    input: z.strictObject({
      id: linkId.nullable(),
      group: z.enum(LINK_GROUPS, { error: "group is not a group of links" }),
      name: linkWords("name"),
      purpose: linkWords("purpose"),
      audience: linkWords("audience"),
      languages: z
        .array(z.string().regex(/^[a-z]{2}$/, "languages must be two-letter codes"))
        .max(20, "languages must be at most 20"),
      url: linkUrl,
      access: z.enum(LINK_ACCESS, { error: "access must be open, password or sign_in" }),
      offline: z.boolean({ error: "offline must be true or false" }),
      roles: z
        .array(z.string().regex(/^[a-z_]{2,20}$/, "roles must be staff roles"))
        .min(1, "roles must be 1 to 10, or null for everybody")
        .max(10, "roles must be 1 to 10, or null for everybody")
        .nullable(),
      counted_as: z
        .string()
        .max(40)
        .regex(/^[a-z]+( [a-z]+)?$/, "counted_as must be a group of pages")
        .nullable(),
      after: z.union([z.literal("first"), linkId]).nullable(),
      expected_updated_at: linkSeen.nullable(),
    }),
    area: () => "brochures",
    args: (input, traceId) => ({
      p_id: input.id,
      p_group: input.group,
      p_name: input.name,
      p_purpose: input.purpose,
      p_audience: input.audience,
      p_languages: input.languages,
      p_url: input.url,
      p_access: input.access,
      p_offline: input.offline,
      p_roles: input.roles,
      p_counted_as: input.counted_as,
      p_after: input.after,
      p_expected_updated_at: input.expected_updated_at,
      p_trace_id: traceId,
    }),
    logIds: (input): Record<string, string> => (input.id ? { id: input.id } : {}),
  }),
  hide_staff_link: defineAction({
    rpc: "admin_hide_staff_link",
    access: "w",
    input: z.strictObject({
      id: linkId,
      hidden: z.boolean({ error: "hidden must be true or false" }),
      expected_updated_at: linkSeen,
    }),
    area: () => "brochures",
    args: (input, traceId) => ({
      p_id: input.id,
      p_hidden: input.hidden,
      p_expected_updated_at: input.expected_updated_at,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({ id: input.id }),
  }),
  // For every reader: anybody may ask whether the links work before sending one.
  staff_links_checked: defineAction({
    rpc: "admin_staff_links_checked",
    access: "w",
    input: z.strictObject({
      results: z
        .array(z.strictObject({ id: linkId, url: linkUrl, ok: z.boolean() }))
        .min(1, `results must be 1 to ${LINK_CHECKS_MAX}`)
        .max(LINK_CHECKS_MAX, `results must be 1 to ${LINK_CHECKS_MAX}`),
    }),
    area: () => "overview",
    args: (input, traceId) => ({ p_results: input.results, p_trace_id: traceId }),
    logIds: (input) => ({ links: String(input.results.length) }),
  }),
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
  add_car_market: defineAction({
    rpc: "admin_add_car_market",
    access: "w",
    input: z.strictObject({
      model_id: carId,
      market: country,
      configurator_id: configurator("configurator_id"),
    }),
    area: () => "catalogue",
    args: (input, traceId) => ({
      p_model_id: input.model_id,
      p_market_code: input.market,
      p_configurator_id: input.configurator_id,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({ id: input.model_id }),
  }),
  set_car_market_configurator: defineAction({
    rpc: "admin_set_car_market_configurator",
    access: "w",
    input: z.strictObject({
      model_id: carId,
      market: country,
      expected_configurator_id: configurator("expected_configurator_id"),
      configurator_id: configurator("configurator_id"),
    }),
    area: () => "catalogue",
    args: (input, traceId) => ({
      p_model_id: input.model_id,
      p_market_code: input.market,
      p_expected_configurator_id: input.expected_configurator_id,
      p_configurator_id: input.configurator_id,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({ id: input.model_id }),
  }),
  remove_car_market: defineAction({
    rpc: "admin_remove_car_market",
    access: "w",
    input: z.strictObject({
      model_id: carId,
      market: country,
      expected_configurator_id: configurator("expected_configurator_id"),
    }),
    area: () => "catalogue",
    args: (input, traceId) => ({
      p_model_id: input.model_id,
      p_market_code: input.market,
      p_expected_configurator_id: input.expected_configurator_id,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({ id: input.model_id }),
  }),
  add_brand_market: defineAction({
    rpc: "admin_add_brand_market",
    access: "w",
    input: z.strictObject({
      brand_id: brandId,
      market: country,
      currency: z
        .string({ error: "currency must be a three-letter code" })
        .regex(/^[A-Z]{3}$/, "currency must be a three-letter code"),
      locale: z
        .string({ error: "locale must be like en or ar-EG" })
        .regex(/^[a-z]{2}(-[A-Z]{2})?$/, "locale must be like en or ar-EG"),
    }),
    area: () => "catalogue",
    args: (input, traceId) => ({
      p_brand_id: input.brand_id,
      p_market_code: input.market,
      p_currency: input.currency,
      p_locale: input.locale,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({ brand_id: input.brand_id }),
  }),
  remove_brand_market: defineAction({
    rpc: "admin_remove_brand_market",
    access: "w",
    input: z.strictObject({
      brand_id: brandId,
      market: country,
      // The text the read gave, untouched: a Date would drop the microseconds and never match.
      expected_updated_at: z.iso.datetime({
        offset: true,
        error: "expected_updated_at must be the time the read gave",
      }),
    }),
    area: () => "catalogue",
    args: (input, traceId) => ({
      p_brand_id: input.brand_id,
      p_market_code: input.market,
      p_expected_updated_at: input.expected_updated_at,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({ brand_id: input.brand_id }),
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
  // The new leads (A9). The answers to a reveal and an export hold full contact details: they go to
  // the caller and nowhere else (runCall logs no data). The database caps and records both.
  reveal_lead_contact: defineAction({
    rpc: "admin_reveal_lead_contact",
    access: "w",
    input: z.strictObject({
      id: leadId,
      field: z.enum(CONTACT_FIELDS, { error: "field must be phone or email" }),
    }),
    area: () => "leads",
    args: (input, traceId) => ({ p_id: input.id, p_field: input.field, p_trace_id: traceId }),
    logIds: (input) => ({ id: input.id, field: input.field }),
  }),
  export_leads: defineAction({
    rpc: "admin_export_leads",
    access: "w",
    // Every filter is required, null for none, so a missing key never widens an export by accident.
    input: z.strictObject({
      market: z
        .string({ error: "market must be a string or null" })
        .regex(/^[A-Z]{2}$/, "market must be a two-letter code")
        .nullable(),
      type: z.enum(LEAD_TYPES, { error: "type is not a lead type" }).nullable(),
      status: leadStatus.nullable(),
      from: day("from").nullable(),
      to: day("to").nullable(),
    }),
    area: () => "leads",
    args: (input, traceId) => ({
      p_market: input.market,
      p_type: input.type,
      p_status: input.status,
      p_from: input.from,
      p_to: input.to,
      p_trace_id: traceId,
    }),
    logIds: () => ({}),
  }),
  set_lead_status: defineAction({
    rpc: "admin_set_lead_status",
    access: "w",
    input: z.strictObject({ id: leadId, status: leadStatus }),
    area: () => "leads",
    args: (input, traceId) => ({ p_id: input.id, p_status: input.status, p_trace_id: traceId }),
    // lead_status: `status` is the log line's own HTTP status.
    logIds: (input) => ({ id: input.id, lead_status: input.status }),
  }),
  add_lead_note: defineAction({
    rpc: "admin_add_lead_note",
    access: "w",
    input: z.strictObject({
      id: leadId,
      note: z
        .string({ error: "note is required" })
        .trim()
        .min(1, `note must be 1 to ${LEAD_NOTE_MAX_LENGTH} characters`)
        .max(LEAD_NOTE_MAX_LENGTH, `note must be 1 to ${LEAD_NOTE_MAX_LENGTH} characters`),
    }),
    area: () => "leads",
    args: (input, traceId) => ({ p_id: input.id, p_note: input.note, p_trace_id: traceId }),
    logIds: (input) => ({ id: input.id }),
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
