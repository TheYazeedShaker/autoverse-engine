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
  AlertKind,
  ClientRole,
  CarSettingsSections,
  ChargeKind,
  ContractStatusToSet,
  DatabaseFunctions,
  InvoiceLineToSave,
  LeadContactField,
  LeadStatus,
  LeadType,
  LegacyLeadStatus,
  PaymentMethodToSave,
  SoftDeleteEntity,
  StaffLinkAccess,
  StaffLinkGroup,
  TypedCostCategory,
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
const trimId = z.guid({ error: "trim_id must be a UUID" });

const LEGACY_LEAD_STATUSES = [
  "new",
  "contacted",
  "scheduled",
  "closed",
] as const satisfies readonly LegacyLeadStatus[];
/** What admin_mark_alerts_read takes at once. */
export const ALERTS_MARK_MAX = 50;
/** What admin_mark_notifications_read takes at once: what the bell is given. */
export const NOTIFICATIONS_MARK_MAX = 50;
/** What admin_put_away_problems and admin_bring_back_problems take at once. */
export const PROBLEMS_CHANGE_MAX = 200;
/** The older requests, the alerts and unusual activity have numbers for ids. */
const rowId = (name: string) =>
  z
    .number({ error: `${name} must be a row's number` })
    .int(`${name} must be a row's number`)
    .positive(`${name} must be a row's number`);
/** The rows on the screen, never "all": one that arrived meanwhile is left alone. */
const rowIds = (max: number) =>
  z.strictObject({
    ids: z
      .array(rowId("ids"), { error: "ids must be a list of ids" })
      .min(1, `ids must hold 1 to ${max} ids`)
      .max(max, `ids must hold 1 to ${max} ids`),
  });
const legacyLeadId = rowId("id");
const legacyStatus = (name: string) =>
  z.enum(LEGACY_LEAD_STATUSES, {
    error: `${name} must be new, contacted, scheduled or closed`,
  });

/** app_auth.alert_kinds() (registry.test.ts compares them). */
export const ALERT_KINDS = [
  "pictures_down",
  "pictures_up",
  "protected_frames_down",
  "unusual",
  "budget_80",
  "budget_100",
  "contract_soon",
  "contract_ended",
  "trial_soon",
  "trial_ended",
  "invoice_overdue",
  "invoice_past_due",
  "lead_waiting",
  "tokens_out",
] as const satisfies readonly AlertKind[];
const alertKind = (name: string) => z.enum(ALERT_KINDS, { error: `${name} must be an alert kind` });
const yesNo = (name: string) => z.boolean({ error: `${name} must be true or false` });
const alertAddress = z
  .string({ error: "address is required" })
  .trim()
  .toLowerCase()
  .min(6, "address must be an email address")
  .max(320, "address must be an email address")
  .regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, "address must be an email address");
/** An address as the screen showed it. Its kinds as stored, which may hold one this doesn't know. */
const recipientSeen = z.strictObject(
  { on: yesNo("expected.on"), kinds: z.array(z.string().max(60)).max(50).nullable() },
  { error: "expected must be what the screen showed" },
);

const countryList = (name: string) =>
  z
    .array(z.string().regex(/^[A-Z]{2}$/, `${name} must be two-letter codes`), {
      error: `${name} must be a list of two-letter codes`,
    })
    .max(30, `${name} must hold at most 30 countries`);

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
/** The most older requests one export holds: the database's own limit. */
export const LEAD_EXPORT_MAX = 500;
const leadNote = z
  .string({ error: "note is required" })
  .trim()
  .min(1, `note must be 1 to ${LEAD_NOTE_MAX_LENGTH} characters`)
  .max(LEAD_NOTE_MAX_LENGTH, `note must be 1 to ${LEAD_NOTE_MAX_LENGTH} characters`);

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
const linkWords = (name: keyof typeof LINK_LENGTHS) => {
  const says = `${name} must be 1 to ${LINK_LENGTHS[name]} characters`;
  return z.string({ error: says }).trim().min(1, says).max(LINK_LENGTHS[name], says);
};
/** As the database: https, a website's name, and no port, user or number for a host. */
const linkUrl = linkWords("url").regex(
  /^https:\/\/([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}([/?#]\S*)?$/i,
  "url must start with https:// and a website's name",
);
const TYPED_COST_CATEGORIES = [
  "railway",
  "supabase",
  "vercel",
  "domains",
  "production",
  "salaries",
  "other",
] as const satisfies readonly TypedCostCategory[];
const monthStart = day("month").endsWith("-01", "month must be the first day of a month");
const decimals = (name: string, places: number, max: number) =>
  z
    .number({ error: `${name} must be a number` })
    .max(max, `${name} must be at most ${max}`)
    .refine((n) => Number(n.toFixed(places)) === n, {
      error: `${name} must have at most ${places} decimals`,
    });
const costNote = z
  .string({ error: "note must be a string or null" })
  .trim()
  .max(2000, "note must be at most 2000 characters")
  .nullable();
/** The database's own limits for a client's contract (registry.test.ts compares them). */
export const CONTRACT_LENGTHS = {
  notes: 2000,
  charge: 200,
  exception_reason: 500,
  topup_note: 500,
  topup_reason: 400,
} as const;
export const TOPUP_TOKENS_MAX = 100_000_000;
export const CHARGE_QUANTITY_MAX = 99_999;
const CONTRACT_STATUSES = [
  "trial",
  "active",
  "past_due",
  "paused",
] as const satisfies readonly ContractStatusToSet[];
const CHARGE_KINDS = [
  "configurator",
  "addon",
  "production",
] as const satisfies readonly ChargeKind[];
const amount = (name: string) =>
  decimals(name, 2, 9_999_999_999.99).min(0, `${name} must be 0 or more`);
const contractText = (name: string, max: number) =>
  z
    .string({ error: `${name} must be text or null` })
    .trim()
    .max(max, `${name} must be at most ${max} characters`);
const contractReason = (max: number) => contractText("reason", max).min(1, "a reason is required");
const chargeLine = (name: string) =>
  contractText(name, CONTRACT_LENGTHS.charge).regex(
    // eslint-disable-next-line no-control-regex -- matching control characters is the point
    /^[^\u0000-\u001f\u007f]*$/,
    `${name} must be on one line`,
  );
const wholeTokens = (min: number) => {
  const says = `tokens must be a whole number from ${min} to ${TOPUP_TOKENS_MAX}`;
  return z.number({ error: says }).int(says).min(min, says).max(TOPUP_TOKENS_MAX, says);
};
/** What was changed, and only that: a field that isn't there stays as it is. */
const changed = <S extends z.ZodRawShape>(shape: S) =>
  z
    .strictObject(shape)
    .refine((changes) => Object.keys(changes).length > 0, { error: "nothing to save" });
const ofContract = {
  organisation_id: z.guid({ error: "organisation_id must be a UUID" }),
  expected_state: z
    .string({ error: "expected_state is required" })
    .regex(/^[0-9a-f]{32}$/, "expected_state must be the state the read gave"),
};
/** preview: say what it would do to the client, and save nothing. confirmed: that answer's `confirm`. */
const ofClientChange = {
  ...ofContract,
  confirmed: z
    .string({ error: "confirmed must be the preview's confirm, or null" })
    .regex(/^[0-9a-f]{32}$/, "confirmed must be the preview's confirm, or null")
    .nullable(),
  preview: yesNo("preview"),
};
const clientChange = (
  input: { expected_state: string; confirmed: string | null; preview: boolean },
  traceId: string,
) => ({
  p_expected_state: input.expected_state,
  p_confirmed: input.confirmed,
  p_preview: input.preview,
  p_trace_id: traceId,
});
const changeIds = (input: { organisation_id: string; preview: boolean }) => ({
  organisation_id: input.organisation_id,
  preview: String(input.preview),
});
const featureKey = z
  .string({ error: "key is required" })
  .regex(/^[a-z0-9_.]{1,100}$/, "key must be a feature's");
/** As the database: 1 to 120 characters on one line. It also refuses marks nobody can see. */
export const STAFF_NAME_MAX = 120;
const NAME_SAYS = `name must be 1 to ${STAFF_NAME_MAX} characters, on one line`;
const personName = z
  .string({ error: NAME_SAYS })
  .trim()
  .min(1, NAME_SAYS)
  .max(STAFF_NAME_MAX, NAME_SAYS)
  .regex(/^\P{Cc}+$/u, NAME_SAYS);
/** As the database: one line, with Arabic letters in it. A name without one is the English one, which stands in. */
export const CAR_NAME_MAX = 120;
const ARABIC_SAYS = `name_ar must have Arabic letters, on one line, with at most ${CAR_NAME_MAX} characters`;
/** As the database: https, a website's name, and no port, user or number for a host. */
const priceSource = z
  .string({ error: "source_url must be a link or null" })
  .trim()
  .max(2048, "source_url must be at most 2048 characters")
  .regex(
    /^https:\/\/([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}([/?#][^\s"<>]*)?$/i,
    "source_url must start with https:// and a website's name",
  );
const CAR_SETTINGS_BYTES = 24_000;
const configuratorKey = (name: string) =>
  z.string({ error: `${name} is required` }).regex(/^[A-Za-z0-9_-]{1,64}$/, `${name} is not an id`);
const fingerprint = (name: string) =>
  z
    .string({ error: `${name} is required` })
    .regex(/^[A-Za-z0-9:_-]{8,128}$/, `${name} must be the live file's fingerprint`);
const settingsObject = z.record(z.string(), z.json()).nullable();
const settingsList = z.array(z.json()).nullable();
/** The seven edited sections, every one of them: a missing key never removes one by accident. */
const carSettings = (name: string): z.ZodType<CarSettingsSections> =>
  z
    .strictObject({
      ui: settingsObject,
      defaults: settingsObject,
      lightings: settingsList,
      defaults_lighting: z.string().nullable(),
      dayNight: settingsObject,
      interactionBase: settingsObject,
      interactions: settingsList,
    })
    .refine((s) => new TextEncoder().encode(JSON.stringify(s)).length <= CAR_SETTINGS_BYTES, {
      error: `${name} is too large`,
    });
const timeSeen = z.iso.datetime({
  offset: true,
  error: "expected_updated_at must be the time the read gave",
});
const brochureId = (name: string) =>
  z
    .string({ error: `${name} is required` })
    .regex(/^[a-z0-9][a-z0-9-]{0,79}$/, `${name} must be an id, as the read gave it`);
/** Which brochure, and what the person was looking at. */
const brochurePage = {
  brand: brochureId("brand"),
  market: z
    .string({ error: "market is required" })
    .regex(/^[A-Z]{2}$/, "market must be a country's two letters"),
  model: brochureId("model"),
  expected_updated_at: timeSeen.nullable(),
};
const invoiceId = z.guid({ error: "id must be a UUID" });
const invoiceNumber = z
  .string({ error: "typed_number is required" })
  .trim()
  .regex(/^NM-[0-9]{4}-[0-9]{4,}$/, "typed_number must be the invoice's number");
const neededWords = (name: string, max: number) =>
  z
    .string({ error: `${name} is required` })
    .trim()
    .min(1, `${name} is required`)
    .max(max, `${name} must be at most ${max} characters`);
const optionalWords = (name: string, max: number) =>
  z
    .string({ error: `${name} must be a string or null` })
    .trim()
    .max(max, `${name} must be at most ${max} characters`)
    .nullable();
const PAYMENT_METHODS = [
  "bank transfer",
  "cash",
  "cheque",
  "card",
  "other",
] as const satisfies readonly PaymentMethodToSave[];
const INVOICE_LINE_KINDS = [
  "plan",
  "configurator",
  "addon",
  "production",
  "credits",
  "other",
] as const satisfies readonly InvoiceLineToSave["kind"][];
/** Which report, and what the person was looking at. */
const clientReport = {
  organisation_id: z.guid({ error: "organisation_id must be a UUID" }),
  month: z.iso
    .date({ error: "month must be a month's first day" })
    .refine((day) => day.endsWith("-01"), { error: "month must be a month's first day" }),
  expected_updated_at: timeSeen.nullable(),
};
/** What a line bills stays with its id; it can't be sent. */
const invoiceLine = z.strictObject({
  id: rowId("id").nullable(),
  description: neededWords("description", 300),
  description_ar: optionalWords("description_ar", 300),
  kind: z.enum(INVOICE_LINE_KINDS, { error: "kind is not a kind of line" }),
  quantity: decimals("quantity", 3, 100_000)
    .min(-100_000, "quantity must be at least -100000")
    .refine((n) => n !== 0, { error: "quantity must not be 0" }),
  unit_price: decimals("unit_price", 2, 100_000_000).min(
    -100_000_000,
    "unit_price must be at least -100000000",
  ),
});

/** A client's texts, as long as the database takes them (registry.test.ts compares them). */
export const CLIENT_LENGTHS = {
  name: 160,
  name_ar: 160,
  country: 60,
  billing_email: 200,
  notes: 2000,
  contact_name: 160,
  contact_email: 200,
} as const;
type ClientText = keyof typeof CLIENT_LENGTHS;
const clientText = (name: ClientText) =>
  z
    .string({ error: `${name} must be text or null` })
    .trim()
    .max(CLIENT_LENGTHS[name], `${name} must be at most ${CLIENT_LENGTHS[name]} characters`);
const clientLine = (name: ClientText) =>
  // eslint-disable-next-line no-control-regex -- matching control characters is the point
  clientText(name).regex(/^[^\u0000-\u001f\u007f]*$/, `${name} must be on one line`);
const clientEmail = (name: ClientText) =>
  clientLine(name).regex(/^([^@\s]+@[^@\s]+\.[^@\s]+)?$/, `${name} must be an email address`);
const clientName = clientLine("name").min(1, "a client needs a name");
/** Only the fields that are there are saved; null or nothing typed empties one. */
const clientFields = {
  name_ar: clientLine("name_ar").nullable().optional(),
  country: clientLine("country").nullable().optional(),
  currency: z.enum(["USD", "EGP"], { error: "currency must be USD or EGP" }).optional(),
  billing_email: clientEmail("billing_email").nullable().optional(),
  notes: clientText("notes").nullable().optional(),
};
const something = (changes: object) => Object.keys(changes).length > 0;
const clientId = z.guid({ error: "organisation_id must be a UUID" });
const clientBrand = z
  .string({ error: "brand_id is required" })
  .min(1, "brand_id is required (1 to 200 characters)")
  .max(200, "brand_id is required (1 to 200 characters)");
/** As the screen showed it, which may be one this doesn't know. */
const marketSeen = z
  .string({ error: "expected_market must be the market on the screen, or null" })
  .max(40)
  .nullable();
const CLIENT_ROLES = ["owner", "creator", "viewer"] as const satisfies readonly ClientRole[];
const clientRole = (name: string) =>
  z.enum(CLIENT_ROLES, { error: `${name} must be owner, creator or viewer` });
const clientPerson = {
  organisation_id: clientId,
  user_id: z.guid({ error: "user_id must be a UUID" }),
};
const ofClient = (input: { organisation_id: string }) => ({
  organisation_id: input.organisation_id,
});
const ofClientBrand = (input: { organisation_id: string; brand_id: string }) => ({
  organisation_id: input.organisation_id,
  brand_id: input.brand_id,
});

export const ACTIONS = {
  // A client, its brands and its people. No name, address or note is ever logged.
  add_client: defineAction({
    rpc: "admin_add_client",
    access: "w",
    input: z.strictObject({ name: clientName, ...clientFields }),
    area: () => "clients",
    args: (input, traceId) => ({ p_fields: input, p_trace_id: traceId }),
    logIds: () => ({}),
  }),
  update_client: defineAction({
    rpc: "admin_update_client",
    access: "w",
    input: z.strictObject({
      organisation_id: clientId,
      changes: z
        .strictObject({ name: clientName.optional(), ...clientFields })
        .refine(something, { error: "nothing to save" }),
      expected_updated_at: timeSeen,
    }),
    area: () => "clients",
    args: (input, traceId) => ({
      p_org_id: input.organisation_id,
      p_changes: input.changes,
      p_expected_updated_at: input.expected_updated_at,
      p_trace_id: traceId,
    }),
    logIds: ofClient,
  }),
  archive_client: defineAction({
    rpc: "admin_archive_client",
    access: "w",
    input: z.strictObject({
      organisation_id: clientId,
      // What the person typed. The database compares it with the client's name.
      typed_name: z
        .string({ error: "typed_name must be the client's name" })
        .min(1, "typed_name must be the client's name")
        .max(200, "typed_name must be the client's name"),
      expected_updated_at: timeSeen,
    }),
    area: () => "clients",
    args: (input, traceId) => ({
      p_org_id: input.organisation_id,
      p_typed_name: input.typed_name,
      p_expected_updated_at: input.expected_updated_at,
      p_trace_id: traceId,
    }),
    logIds: ofClient,
  }),
  bring_back_client: defineAction({
    rpc: "admin_bring_back_client",
    access: "w",
    input: z.strictObject({ organisation_id: clientId, expected_updated_at: timeSeen }),
    area: () => "clients",
    args: (input, traceId) => ({
      p_org_id: input.organisation_id,
      p_expected_updated_at: input.expected_updated_at,
      p_trace_id: traceId,
    }),
    logIds: ofClient,
  }),
  add_client_brand: defineAction({
    rpc: "admin_add_client_brand",
    access: "w",
    input: z.strictObject({
      organisation_id: clientId,
      brand_id: clientBrand,
      market: market.nullable(),
    }),
    area: () => "clients",
    args: (input, traceId) => ({
      p_org_id: input.organisation_id,
      p_brand_id: input.brand_id,
      p_market: input.market,
      p_trace_id: traceId,
    }),
    logIds: ofClientBrand,
  }),
  change_client_brand_market: defineAction({
    rpc: "admin_change_client_brand_market",
    access: "w",
    input: z.strictObject({
      organisation_id: clientId,
      brand_id: clientBrand,
      market: market.nullable(),
      expected_market: marketSeen,
    }),
    area: () => "clients",
    args: (input, traceId) => ({
      p_org_id: input.organisation_id,
      p_brand_id: input.brand_id,
      p_market: input.market,
      p_expected_market: input.expected_market,
      p_trace_id: traceId,
    }),
    logIds: ofClientBrand,
  }),
  take_off_client_brand: defineAction({
    rpc: "admin_take_off_client_brand",
    access: "w",
    input: z.strictObject({
      organisation_id: clientId,
      brand_id: clientBrand,
      expected_market: marketSeen,
    }),
    area: () => "clients",
    args: (input, traceId) => ({
      p_org_id: input.organisation_id,
      p_brand_id: input.brand_id,
      p_expected_market: input.expected_market,
      p_trace_id: traceId,
    }),
    logIds: ofClientBrand,
  }),
  set_brand_contact: defineAction({
    rpc: "admin_set_brand_contact",
    access: "w",
    input: z.strictObject({
      organisation_id: clientId,
      brand_id: clientBrand,
      changes: z
        .strictObject({
          contact_name: clientLine("contact_name").nullable().optional(),
          contact_email: clientEmail("contact_email").nullable().optional(),
          notes: clientFields.notes,
        })
        .refine(something, { error: "nothing to save" }),
      expected_updated_at: timeSeen.nullable(),
    }),
    area: () => "clients",
    args: (input, traceId) => ({
      p_org_id: input.organisation_id,
      p_brand_id: input.brand_id,
      p_changes: input.changes,
      p_expected_updated_at: input.expected_updated_at,
      p_trace_id: traceId,
    }),
    logIds: ofClientBrand,
  }),
  set_client_person_role: defineAction({
    rpc: "admin_set_client_person_role",
    access: "w",
    input: z.strictObject({
      ...clientPerson,
      role: clientRole("role"),
      expected_role: clientRole("expected_role"),
    }),
    area: () => "clients",
    args: (input, traceId) => ({
      p_org_id: input.organisation_id,
      p_user_id: input.user_id,
      p_role: input.role,
      p_expected_role: input.expected_role,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({ ...ofClient(input), user_id: input.user_id }),
  }),
  remove_client_person: defineAction({
    rpc: "admin_remove_client_person",
    access: "w",
    input: z.strictObject({ ...clientPerson, expected_role: clientRole("expected_role") }),
    area: () => "clients",
    args: (input, traceId) => ({
      p_org_id: input.organisation_id,
      p_user_id: input.user_id,
      p_expected_role: input.expected_role,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({ ...ofClient(input), user_id: input.user_id }),
  }),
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
      expected_updated_at: timeSeen.nullable(),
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
  request_brochure_publish: defineAction({
    rpc: "admin_request_brochure_publish",
    access: "w",
    input: z.strictObject({
      ...brochurePage,
      action: z.enum(["publish", "put_back"], { error: "action must be publish or put_back" }),
      fingerprint: z
        .string()
        .regex(/^[0-9a-f]{32}$/, "fingerprint must be what the page's read gave")
        .nullable(),
      version: rowId("version").nullable(),
      agreed_by: optionalWords("agreed_by", 120),
      agreed_on: z.iso.date({ error: "agreed_on must be a day" }).nullable(),
      agreement_kept_at: optionalWords("agreement_kept_at", 500),
    }),
    area: () => "brochures",
    args: (input, traceId) => ({
      p_brand_id: input.brand,
      p_market: input.market,
      p_model_id: input.model,
      p_action: input.action,
      p_fingerprint: input.fingerprint,
      p_version: input.version,
      p_agreed_by: input.agreed_by,
      p_agreed_on: input.agreed_on,
      p_agreement_kept_at: input.agreement_kept_at,
      p_expected_updated_at: input.expected_updated_at,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({
      brochure: `${input.brand}/${input.model}/${input.market}`,
      action: input.action,
    }),
  }),
  take_down_brochure: defineAction({
    rpc: "admin_take_down_brochure",
    access: "w",
    input: z.strictObject({
      ...brochurePage,
      offline: yesNo("offline"),
      page_brand: brochureId("page_brand").nullable(),
    }),
    area: () => "brochures",
    args: (input, traceId) => ({
      p_brand_id: input.brand,
      p_market: input.market,
      p_model_id: input.model,
      p_offline: input.offline,
      p_page_brand: input.page_brand,
      p_expected_updated_at: input.expected_updated_at,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({
      brochure: `${input.brand}/${input.model}/${input.market}`,
      offline: String(input.offline),
    }),
  }),
  hide_staff_link: defineAction({
    rpc: "admin_hide_staff_link",
    access: "w",
    input: z.strictObject({
      id: linkId,
      hidden: z.boolean({ error: "hidden must be true or false" }),
      expected_updated_at: timeSeen,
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
  // A car's Setup and Interactions, kept before they are sent to the configurator server. A setting is never logged.
  save_car_settings: defineAction({
    rpc: "admin_save_car_settings",
    access: "w",
    input: z.strictObject({
      brand_key: configuratorKey("brand_key"),
      model_key: configuratorKey("model_key"),
      expected_version: z
        .number({ error: "expected_version must be a number" })
        .int("expected_version must be a whole number")
        .min(0, "expected_version must be 0 or more"),
      based_on: fingerprint("based_on"),
      sections: carSettings("sections"),
      live_sections: carSettings("live_sections").nullable(),
    }),
    area: () => "catalogue",
    args: (input, traceId) => ({
      p_brand_key: input.brand_key,
      p_model_key: input.model_key,
      p_expected_version: input.expected_version,
      p_based_on: input.based_on,
      p_sections: input.sections,
      p_live_sections: input.live_sections,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({ expected_version: String(input.expected_version) }),
  }),
  mark_car_settings_live: defineAction({
    rpc: "admin_mark_car_settings_live",
    access: "w",
    input: z.strictObject({
      brand_key: configuratorKey("brand_key"),
      model_key: configuratorKey("model_key"),
      version: z
        .number({ error: "version must be a number" })
        .int("version must be a whole number")
        .min(1, "version must be 1 or more"),
      fingerprint: fingerprint("fingerprint"),
    }),
    area: () => "catalogue",
    args: (input, traceId) => ({
      p_brand_key: input.brand_key,
      p_model_key: input.model_key,
      p_version: input.version,
      p_fingerprint: input.fingerprint,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({ version: String(input.version) }),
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
  // A car's prices, for the owner and operations (the RPC checks the role too), and its Arabic name. An amount, a
  // link or a name is never logged.
  set_trim_price: defineAction({
    rpc: "admin_set_trim_price",
    access: "w",
    // Every key is required, null where it says so, so a missing one never changes what a price says.
    input: z.strictObject({
      trim_id: trimId,
      market: country,
      expected_updated_at: timeSeen.nullable(),
      amount: decimals("amount", 2, 9_999_999_999.99)
        .positive("amount must be more than 0")
        .nullable(),
      on_request: yesNo("on_request"),
      is_official: yesNo("is_official"),
      source_url: priceSource.nullable(),
      seen_on: day("seen_on").nullable(),
    }),
    area: () => "catalogue",
    args: (input, traceId) => ({
      p_trim_id: input.trim_id,
      p_market_code: input.market,
      p_expected_updated_at: input.expected_updated_at,
      p_price_amount: input.amount,
      p_on_request: input.on_request,
      p_is_official: input.is_official,
      p_source_url: input.source_url,
      p_seen_on: input.seen_on,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({ trim_id: input.trim_id, market: input.market }),
  }),
  remove_trim_price: defineAction({
    rpc: "admin_remove_trim_price",
    access: "w",
    input: z.strictObject({ trim_id: trimId, market: country, expected_updated_at: timeSeen }),
    area: () => "catalogue",
    args: (input, traceId) => ({
      p_trim_id: input.trim_id,
      p_market_code: input.market,
      p_expected_updated_at: input.expected_updated_at,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({ trim_id: input.trim_id, market: input.market }),
  }),
  set_car_arabic_name: defineAction({
    rpc: "admin_set_car_arabic_name",
    access: "w",
    input: z.strictObject({
      model_id: carId,
      name_ar: z
        .string({ error: ARABIC_SAYS })
        .trim()
        .max(CAR_NAME_MAX, ARABIC_SAYS)
        .regex(/^\P{Cc}+$/u, ARABIC_SAYS)
        .regex(/[\u0621-\u064a\u0671-\u06d3]/, ARABIC_SAYS)
        .nullable(),
      // As the screen showed it, which may be the English one.
      expected_name_ar: z.string({ error: "expected_name_ar must be the name on the screen" }),
    }),
    area: () => "catalogue",
    args: (input, traceId) => ({
      p_model_id: input.model_id,
      p_name_ar: input.name_ar,
      p_expected_name_ar: input.expected_name_ar,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({ id: input.model_id }),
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
    input: z.strictObject({ id: leadId, note: leadNote }),
    area: () => "leads",
    args: (input, traceId) => ({ p_id: input.id, p_note: input.note, p_trace_id: traceId }),
    logIds: (input) => ({ id: input.id }),
  }),
  // The older requests. The database lets whoever reads leads reveal; it is still counted as a write.
  reveal_legacy_lead_contact: defineAction({
    rpc: "admin_reveal_legacy_lead_contact",
    access: "w",
    input: z.strictObject({
      id: legacyLeadId,
      field: z.enum(CONTACT_FIELDS, { error: "field must be phone or email" }),
    }),
    area: () => "leads",
    args: (input, traceId) => ({ p_id: input.id, p_field: input.field, p_trace_id: traceId }),
    logIds: (input) => ({ id: String(input.id), field: input.field }),
  }),
  set_legacy_lead_status: defineAction({
    rpc: "admin_set_legacy_lead_status",
    access: "w",
    input: z.strictObject({
      id: legacyLeadId,
      status: legacyStatus("status"),
      expected_status: legacyStatus("expected_status"),
    }),
    area: () => "leads",
    args: (input, traceId) => ({
      p_id: input.id,
      p_status: input.status,
      p_expected_status: input.expected_status,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({ id: String(input.id), lead_status: input.status }),
  }),
  add_legacy_lead_note: defineAction({
    rpc: "admin_add_legacy_lead_note",
    access: "w",
    input: z.strictObject({ id: legacyLeadId, note: leadNote }),
    area: () => "leads",
    args: (input, traceId) => ({ p_id: input.id, p_note: input.note, p_trace_id: traceId }),
    logIds: (input) => ({ id: String(input.id) }),
  }),
  // By the ids on the screen: the page's filters follow the Catalogue, which the database's row doesn't have.
  export_legacy_leads: defineAction({
    rpc: "admin_export_legacy_leads",
    access: "w",
    input: rowIds(LEAD_EXPORT_MAX),
    area: () => "leads",
    args: (input, traceId) => ({ p_ids: input.ids, p_trace_id: traceId }),
    logIds: (input) => ({ leads: String(input.ids.length) }),
  }),
  mark_alerts_read: defineAction({
    rpc: "admin_mark_alerts_read",
    access: "w",
    input: rowIds(ALERTS_MARK_MAX),
    area: () => "system",
    args: (input, traceId) => ({ p_ids: input.ids, p_trace_id: traceId }),
    logIds: (input) => ({ alerts: String(input.ids.length) }),
  }),
  // Unusual activity: whoever may change the Overview, which is the owner.
  solve_problem: defineAction({
    rpc: "admin_solve_problem",
    access: "w",
    input: z.strictObject({ id: rowId("id") }),
    area: () => "overview",
    args: (input, traceId) => ({ p_id: input.id, p_trace_id: traceId }),
    logIds: (input) => ({ id: String(input.id) }),
  }),
  put_away_problems: defineAction({
    rpc: "admin_put_away_problems",
    access: "w",
    input: rowIds(PROBLEMS_CHANGE_MAX),
    area: () => "overview",
    args: (input, traceId) => ({ p_ids: input.ids, p_trace_id: traceId }),
    logIds: (input) => ({ problems: String(input.ids.length) }),
  }),
  bring_back_problems: defineAction({
    rpc: "admin_bring_back_problems",
    access: "w",
    input: rowIds(PROBLEMS_CHANGE_MAX),
    area: () => "overview",
    args: (input, traceId) => ({ p_ids: input.ids, p_trace_id: traceId }),
    logIds: (input) => ({ problems: String(input.ids.length) }),
  }),
  // Alert emails. An address is never logged. Each says what the screen showed.
  save_alert_recipient: defineAction({
    rpc: "admin_save_alert_recipient",
    access: "w",
    input: z.strictObject({
      address: alertAddress,
      on: yesNo("on"),
      kinds: z
        .array(alertKind("kinds"), {
          error: "kinds must be a list of alert kinds, or null for all",
        })
        .min(1, "kinds must hold at least one, or be null for all")
        .max(ALERT_KINDS.length, "kinds must hold each kind once")
        .nullable(),
      expected: recipientSeen.nullable(),
    }),
    area: () => "system",
    args: (input, traceId) => ({
      p_address: input.address,
      p_on: input.on,
      p_kinds: input.kinds,
      p_expected: input.expected,
      p_trace_id: traceId,
    }),
    logIds: () => ({}),
  }),
  remove_alert_recipient: defineAction({
    rpc: "admin_remove_alert_recipient",
    access: "w",
    input: z.strictObject({ address: alertAddress, expected: recipientSeen }),
    area: () => "system",
    args: (input, traceId) => ({
      p_address: input.address,
      p_expected: input.expected,
      p_trace_id: traceId,
    }),
    logIds: () => ({}),
  }),
  set_alert_kind: defineAction({
    rpc: "admin_set_alert_kind",
    access: "w",
    input: z.strictObject({
      kind: alertKind("kind"),
      on: yesNo("on"),
      expected_on: yesNo("expected_on"),
    }),
    area: () => "system",
    args: (input, traceId) => ({
      p_kind: input.kind,
      p_on: input.on,
      p_expected_on: input.expected_on,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({ kind: input.kind, on: String(input.on) }),
  }),
  pause_alert_emails: defineAction({
    rpc: "admin_pause_alert_emails",
    access: "w",
    input: z.strictObject({
      paused: yesNo("paused"),
      until: day("until").nullable(),
      expected_paused: yesNo("expected_paused"),
      expected_until: day("expected_until").nullable(),
    }),
    area: () => "system",
    args: (input, traceId) => ({
      p_paused: input.paused,
      p_until: input.until,
      p_expected_paused: input.expected_paused,
      p_expected_until: input.expected_until,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({ paused: String(input.paused) }),
  }),
  // N-Gen's sign-ins. No address is sent or logged: a question is named by its time, reason and country.
  mark_ngen_sign_in_fine: defineAction({
    rpc: "admin_mark_ngen_sign_in_fine",
    access: "w",
    input: z.strictObject({
      at: z.iso.datetime({ offset: true, error: "at must be the time the read gave" }),
      flag: z.enum(["country", "many_refused", "no_access"], {
        error: "flag must be country, many_refused or no_access",
      }),
      country: z
        .string({ error: "country must be a two-letter code or null" })
        .regex(/^[A-Z]{2}$/, "country must be a two-letter code or null")
        .nullable(),
    }),
    area: () => "system",
    args: (input, traceId) => ({
      p_at: input.at,
      p_flag: input.flag,
      p_country: input.country,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({ flag: input.flag }),
  }),
  // Another country only, and a client's person only: the database checks both, and says how many sessions ended.
  sign_out_ngen_person: defineAction({
    rpc: "admin_sign_out_ngen_person",
    access: "w",
    input: z.strictObject({
      at: z.iso.datetime({ offset: true, error: "at must be the time the read gave" }),
      country: z
        .string({ error: "country must be a two-letter code" })
        .regex(/^[A-Z]{2}$/, "country must be a two-letter code"),
    }),
    area: () => "system",
    args: (input, traceId) => ({
      p_at: input.at,
      p_country: input.country,
      p_trace_id: traceId,
    }),
    logIds: () => ({}),
  }),
  set_ngen_countries: defineAction({
    rpc: "admin_set_ngen_countries",
    access: "w",
    input: z.strictObject({
      organisation_id: z.guid({ error: "organisation_id must be a UUID" }),
      countries: countryList("countries"),
      expected: countryList("expected"),
    }),
    area: () => "system",
    args: (input, traceId) => ({
      p_org_id: input.organisation_id,
      p_countries: input.countries,
      p_expected: input.expected,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({ organisation_id: input.organisation_id }),
  }),
  // A staff member's name. Never logged, and the database says whose it may be.
  set_own_name: defineAction({
    rpc: "admin_set_own_name",
    access: "w",
    input: z.strictObject({ name: personName, expected_name: z.string().nullable() }),
    area: () => "overview",
    args: (input, traceId) => ({
      p_name: input.name,
      p_expected_name: input.expected_name,
      p_trace_id: traceId,
    }),
    logIds: () => ({}),
  }),
  set_staff_name: defineAction({
    rpc: "admin_set_staff_name",
    access: "w",
    input: z.strictObject({
      user_id: linkId,
      name: personName,
      expected_name: z.string().nullable(),
    }),
    area: () => "staff",
    args: (input, traceId) => ({
      p_user_id: input.user_id,
      p_name: input.name,
      p_expected_name: input.expected_name,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({ user_id: input.user_id }),
  }),
  // A person's own read marks in the bell. The database marks only what that person is given.
  mark_notifications_read: defineAction({
    rpc: "admin_mark_notifications_read",
    access: "w",
    input: z.strictObject({
      keys: z
        .array(
          z.string().regex(/^[a-z_]+:[A-Za-z0-9:._-]{1,200}$/, "keys must be notification keys"),
          { error: "keys must be a list of notification keys" },
        )
        .min(1, `keys must hold 1 to ${NOTIFICATIONS_MARK_MAX} keys`)
        .max(NOTIFICATIONS_MARK_MAX, `keys must hold 1 to ${NOTIFICATIONS_MARK_MAX} keys`),
    }),
    area: () => "overview",
    args: (input, traceId) => ({ p_keys: input.keys, p_trace_id: traceId }),
    logIds: (input) => ({ notifications: String(input.keys.length) }),
  }),
  // Typed costs and exchange rates. Every key is required, null for none. No amount or note is ever logged.
  save_cost: defineAction({
    rpc: "admin_save_cost",
    access: "w",
    input: z.strictObject({
      id: rowId("id").nullable(),
      month: monthStart,
      category: z.enum(TYPED_COST_CATEGORIES, { error: "category must be one a person types" }),
      amount: decimals("amount", 2, 999_999_999_999.99).min(0, "amount must be 0 or more"),
      currency: z.enum(["USD", "EGP"], { error: "currency must be USD or EGP" }),
      organisation_id: z.guid({ error: "organisation_id must be a UUID or null" }).nullable(),
      note: costNote,
      recurring: yesNo("recurring"),
      expected_updated_at: timeSeen.nullable(),
    }),
    area: () => "finance",
    args: (input, traceId) => ({
      p_id: input.id,
      p_month: input.month,
      p_category: input.category,
      p_amount: input.amount,
      p_currency: input.currency,
      p_org_id: input.organisation_id,
      p_note: input.note,
      p_recurring: input.recurring,
      p_expected_updated_at: input.expected_updated_at,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({ id: String(input.id ?? "new"), month: input.month }),
  }),
  remove_cost: defineAction({
    rpc: "admin_remove_cost",
    access: "w",
    input: z.strictObject({ id: rowId("id"), expected_updated_at: timeSeen }),
    area: () => "finance",
    args: (input, traceId) => ({
      p_id: input.id,
      p_expected_updated_at: input.expected_updated_at,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({ id: String(input.id) }),
  }),
  set_fx_rate: defineAction({
    rpc: "admin_set_fx_rate",
    access: "w",
    input: z.strictObject({
      month: monthStart,
      usd_to_egp: decimals("usd_to_egp", 6, 10_000).positive("usd_to_egp must be more than 0"),
      note: costNote,
      expected_usd_to_egp: z
        .number({ error: "expected_usd_to_egp must be the rate on the screen, or null" })
        .nullable(),
    }),
    area: () => "finance",
    args: (input, traceId) => ({
      p_month: input.month,
      p_usd_to_egp: input.usd_to_egp,
      p_note: input.note,
      p_expected_usd_to_egp: input.expected_usd_to_egp,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({ month: input.month }),
  }),
  // A client's contract, charges, exceptions and top-ups. The database says what a change does to the client, and
  // refuses one that nobody said yes to. No amount, name or note is ever logged.
  save_contract: defineAction({
    rpc: "admin_save_contract",
    access: "w",
    input: z.strictObject({
      ...ofClientChange,
      changes: changed({
        plan_id: z.string({ error: "plan_id is required" }).min(1).max(64).optional(),
        status: z
          .enum(CONTRACT_STATUSES, { error: "status must be trial, active, past_due or paused" })
          .optional(),
        billing_cycle: z
          .enum(["monthly", "yearly"], { error: "billing_cycle must be monthly or yearly" })
          .optional(),
        starts_on: day("starts_on").optional(),
        renews_on: day("renews_on").nullable().optional(),
        ends_on: day("ends_on").nullable().optional(),
        trial_ends_on: day("trial_ends_on").nullable().optional(),
        auto_pause_on_end: yesNo("auto_pause_on_end").optional(),
        price: amount("price").nullable().optional(),
        notes: contractText("notes", CONTRACT_LENGTHS.notes).nullable().optional(),
      }),
    }),
    area: () => "clients",
    args: (input, traceId) => ({
      p_org_id: input.organisation_id,
      p_fields: input.changes,
      ...clientChange(input, traceId),
    }),
    logIds: changeIds,
  }),
  end_contract: defineAction({
    rpc: "admin_end_contract",
    access: "w",
    input: z.strictObject({
      ...ofClientChange,
      /** null only for the preview: the database compares it before it saves. */
      typed_name: z.string({ error: "type the client's name" }).trim().max(200).nullable(),
    }),
    area: () => "clients",
    args: (input, traceId) => ({
      p_org_id: input.organisation_id,
      p_typed_name: input.typed_name,
      ...clientChange(input, traceId),
    }),
    logIds: changeIds,
  }),
  save_charge: defineAction({
    rpc: "admin_save_charge",
    access: "w",
    input: z.strictObject({
      ...ofContract,
      id: rowId("id").nullable(),
      changes: changed({
        kind: z
          .enum(CHARGE_KINDS, { error: "kind must be configurator, addon or production" })
          .optional(),
        ref: chargeLine("ref").nullable().optional(),
        label: chargeLine("label").nullable().optional(),
        quantity: z
          .number({ error: "quantity must be a number" })
          .int("quantity must be a whole number")
          .min(1, "quantity must be 1 or more")
          .max(CHARGE_QUANTITY_MAX, `quantity must be at most ${CHARGE_QUANTITY_MAX}`)
          .optional(),
        unit_price: amount("unit_price").nullable().optional(),
        recurring: yesNo("recurring").optional(),
        starts_on: day("starts_on").nullable().optional(),
        ends_on: day("ends_on").nullable().optional(),
      }),
    }),
    area: () => "clients",
    args: (input, traceId) => ({
      p_org_id: input.organisation_id,
      p_id: input.id,
      p_fields: input.changes,
      p_expected_state: input.expected_state,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({
      organisation_id: input.organisation_id,
      id: String(input.id ?? "new"),
    }),
  }),
  remove_charge: defineAction({
    rpc: "admin_remove_charge",
    access: "w",
    input: z.strictObject({ ...ofContract, id: rowId("id") }),
    area: () => "clients",
    args: (input, traceId) => ({
      p_org_id: input.organisation_id,
      p_id: input.id,
      p_expected_state: input.expected_state,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({ organisation_id: input.organisation_id, id: String(input.id) }),
  }),
  save_exception: defineAction({
    rpc: "admin_save_exception",
    access: "w",
    input: z.strictObject({
      ...ofClientChange,
      key: featureKey,
      value: z.union([z.boolean(), z.number(), z.string().max(100), z.null()], {
        error: "value must be on or off, a number, a choice, or null for no limit",
      }),
      reason: contractReason(CONTRACT_LENGTHS.exception_reason),
      expires_on: day("expires_on").nullable(),
    }),
    area: () => "prices",
    args: (input, traceId) => ({
      p_org_id: input.organisation_id,
      p_key: input.key,
      p_value: input.value,
      p_reason: input.reason,
      p_expires_on: input.expires_on,
      ...clientChange(input, traceId),
    }),
    logIds: (input) => ({ ...changeIds(input), feature: input.key }),
  }),
  end_exception: defineAction({
    rpc: "admin_end_exception",
    access: "w",
    input: z.strictObject({ ...ofClientChange, key: featureKey }),
    area: () => "prices",
    args: (input, traceId) => ({
      p_org_id: input.organisation_id,
      p_key: input.key,
      ...clientChange(input, traceId),
    }),
    logIds: (input) => ({ ...changeIds(input), feature: input.key }),
  }),
  add_topup: defineAction({
    rpc: "admin_add_topup",
    access: "w",
    input: z.strictObject({
      ...ofClientChange,
      tokens: wholeTokens(1),
      price: amount("price"),
      bought_on: day("bought_on").nullable(),
      expires_on: day("expires_on").nullable(),
      note: contractText("note", CONTRACT_LENGTHS.topup_note).nullable(),
    }),
    area: () => "prices",
    args: (input, traceId) => ({
      p_org_id: input.organisation_id,
      p_tokens: input.tokens,
      p_price: input.price,
      p_bought_on: input.bought_on,
      p_expires_on: input.expires_on,
      p_note: input.note,
      ...clientChange(input, traceId),
    }),
    logIds: changeIds,
  }),
  correct_topup: defineAction({
    rpc: "admin_correct_topup",
    access: "w",
    input: z.strictObject({
      ...ofClientChange,
      id: rowId("id"),
      tokens: wholeTokens(0),
      price: amount("price"),
      reason: contractReason(CONTRACT_LENGTHS.topup_reason),
    }),
    area: () => "prices",
    args: (input, traceId) => ({
      p_org_id: input.organisation_id,
      p_id: input.id,
      p_tokens: input.tokens,
      p_price: input.price,
      p_reason: input.reason,
      ...clientChange(input, traceId),
    }),
    logIds: (input) => ({ ...changeIds(input), id: String(input.id) }),
  }),
  // Invoices and payments. Every key is required, null where it says so. No amount, address, reason or note is ever
  // logged. Sending only claims it: the admin's server then hands send_id to the configurator server.
  save_invoice: defineAction({
    rpc: "admin_save_invoice",
    access: "w",
    input: z.strictObject({
      id: invoiceId.nullable(),
      organisation_id: z.guid({ error: "organisation_id must be a UUID" }),
      currency: z.enum(["USD", "EGP"], { error: "currency must be USD or EGP" }),
      issue_date: day("issue_date"),
      due_date: day("due_date"),
      period_from: day("period_from").nullable(),
      period_to: day("period_to").nullable(),
      tax_rate: decimals("tax_rate", 4, 1).min(0, "tax_rate must be from 0 to 1"),
      notes: optionalWords("notes", 2000),
      lines: z
        .array(invoiceLine, { error: "lines must be a list" })
        .min(1, "lines must hold 1 to 60 lines")
        .max(60, "lines must hold 1 to 60 lines"),
      expected_updated_at: timeSeen.nullable(),
    }),
    area: () => "finance",
    args: (input, traceId) => ({
      p_id: input.id,
      p_org_id: input.organisation_id,
      p_currency: input.currency,
      p_issue_date: input.issue_date,
      p_due_date: input.due_date,
      p_period_from: input.period_from,
      p_period_to: input.period_to,
      p_tax_rate: input.tax_rate,
      p_notes: input.notes,
      p_lines: input.lines,
      p_expected_updated_at: input.expected_updated_at,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({ id: input.id ?? "new", lines: String(input.lines.length) }),
  }),
  void_invoice: defineAction({
    rpc: "admin_void_invoice",
    access: "w",
    input: z.strictObject({
      id: invoiceId,
      typed_number: invoiceNumber.nullable(),
      reason: neededWords("reason", 2000),
      expected_updated_at: timeSeen,
    }),
    area: () => "finance",
    args: (input, traceId) => ({
      p_id: input.id,
      p_typed_number: input.typed_number,
      p_reason: input.reason,
      p_expected_updated_at: input.expected_updated_at,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({ id: input.id }),
  }),
  record_payment: defineAction({
    rpc: "admin_record_payment",
    access: "w",
    input: z.strictObject({
      invoice_id: z.guid({ error: "invoice_id must be a UUID" }),
      amount: decimals("amount", 2, 999_999_999_999.99).positive("amount must be more than 0"),
      paid_on: day("paid_on"),
      method: z.enum(PAYMENT_METHODS, {
        error: "method must be bank transfer, cash, cheque, card or other",
      }),
      reference: optionalWords("reference", 200),
      note: optionalWords("note", 2000),
      expected_updated_at: timeSeen,
    }),
    area: () => "finance",
    args: (input, traceId) => ({
      p_invoice_id: input.invoice_id,
      p_amount: input.amount,
      p_paid_on: input.paid_on,
      p_method: input.method,
      p_reference: input.reference,
      p_note: input.note,
      p_expected_updated_at: input.expected_updated_at,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({ invoice: input.invoice_id }),
  }),
  void_payment: defineAction({
    rpc: "admin_void_payment",
    access: "w",
    input: z.strictObject({
      id: rowId("id"),
      reason: neededWords("reason", 2000),
      expected_updated_at: timeSeen,
    }),
    area: () => "finance",
    args: (input, traceId) => ({
      p_id: input.id,
      p_reason: input.reason,
      p_expected_updated_at: input.expected_updated_at,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({ id: String(input.id) }),
  }),
  send_invoice: defineAction({
    rpc: "admin_send_invoice",
    access: "w",
    input: z.strictObject({
      id: invoiceId,
      typed_number: invoiceNumber,
      send_to: z
        .string({ error: "send_to is required" })
        .trim()
        .min(3, "send_to must be the address shown")
        .max(320, "send_to must be the address shown"),
      expected_updated_at: timeSeen,
    }),
    area: () => "finance",
    args: (input, traceId) => ({
      p_id: input.id,
      p_typed_number: input.typed_number,
      p_send_to: input.send_to,
      p_expected_updated_at: input.expected_updated_at,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({ id: input.id }),
  }),
  settle_invoice_send: defineAction({
    rpc: "admin_settle_invoice_send",
    access: "w",
    input: z.strictObject({
      send_id: z.guid({ error: "send_id must be a UUID" }),
      arrived: yesNo("arrived"),
    }),
    area: () => "finance",
    args: (input, traceId) => ({
      p_send_id: input.send_id,
      p_arrived: input.arrived,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({ send: input.send_id, arrived: String(input.arrived) }),
  }),
  save_client_report: defineAction({
    rpc: "admin_save_client_report",
    access: "w",
    input: z.strictObject({
      ...clientReport,
      note: optionalWords("note", 600),
      lang: z.enum(["en", "ar"], { error: "lang must be en or ar" }),
    }),
    area: () => "clients",
    args: (input, traceId) => ({
      p_org_id: input.organisation_id,
      p_month: input.month,
      p_note: input.note,
      p_lang: input.lang,
      p_expected_updated_at: input.expected_updated_at,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({ organisation: input.organisation_id, month: input.month }),
  }),
  send_client_report: defineAction({
    rpc: "admin_send_client_report",
    access: "w",
    input: z.strictObject({
      ...clientReport,
      send_to: neededWords("send_to", 320),
      subject: neededWords("subject", 200),
      lines: z
        .array(neededWords("a line", 300), { error: "lines must be a list" })
        .min(1, "lines must hold 1 to 6 sentences")
        .max(6, "lines must hold 1 to 6 sentences"),
      figures_mark: z
        .string({ error: "figures_mark is required" })
        .regex(/^[0-9a-f]{32}$/, "figures_mark must be what the read gave"),
    }),
    area: () => "clients",
    args: (input, traceId) => ({
      p_org_id: input.organisation_id,
      p_month: input.month,
      p_send_to: input.send_to,
      p_subject: input.subject,
      p_lines: input.lines,
      p_figures_mark: input.figures_mark,
      p_expected_updated_at: input.expected_updated_at,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({ organisation: input.organisation_id, month: input.month }),
  }),
  settle_report_send: defineAction({
    rpc: "admin_settle_report_send",
    access: "w",
    input: z.strictObject({
      send_id: z.guid({ error: "send_id must be a UUID" }),
      arrived: yesNo("arrived"),
    }),
    area: () => "clients",
    args: (input, traceId) => ({
      p_send_id: input.send_id,
      p_arrived: input.arrived,
      p_trace_id: traceId,
    }),
    logIds: (input) => ({ send: input.send_id, arrived: String(input.arrived) }),
  }),
  ask_money_run: defineAction({
    rpc: "admin_ask_money_run",
    access: "w",
    input: z.strictObject({}),
    area: () => "finance",
    args: (_input, traceId) => ({ p_trace_id: traceId }),
    logIds: () => ({}),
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
