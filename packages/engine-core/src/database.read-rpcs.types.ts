// The staff read RPCs (PostgREST `/rest/v1/rpc/<name>`): the wrappers over the analytics and ops
// functions, from supabase/migrations/20261216120000_staff_read_wrappers.sql (A5, DB-3), and the
// legacy leads read, from supabase/migrations/20261216180000_leads_expand.sql (A8, DB-4), and the
// catalogue reads, from supabase/migrations/20261216220000_catalogue_expand.sql (A10, DB-5), and the
// Overview's alerts and the change log, from supabase/migrations/20261228180000_overview_reads.sql (A6),
// and the Users page's two, from supabase/migrations/20261229110000_staff_accounts.sql (A7b), and the
// commercial reads, from supabase/migrations/20261230100000_commercial_reads.sql (A15), whose rows are
// typed in database.commercial-reads.types.ts, and the Analytics page's names, request counts and traffic,
// from supabase/migrations/20261230120000_analytics_gaps.sql (A19b), and the Cars pages' two, from
// supabase/migrations/20261231100000_catalogue_reads.sql (A12), typed in database.catalogue-reads.types.ts,
// and each car's market and days, from supabase/migrations/20261231120000_analytics_car_markets.sql (A19b),
// and N-Gen's figures, from supabase/migrations/20261231170000_ngen_analytics.sql (A19b).
//
// HAND-WRITTEN, like database.types.ts, in the shape `supabase gen types typescript` writes under
// `Database["public"]["Functions"]`: `Args` by parameter name (a parameter with a default is
// optional), `Returns` as the function returns it (a set-returning function: an array of rows).
// Dates are `YYYY-MM-DD` strings; `bigint` and `numeric` come back from PostgREST as JSON numbers.
// database.read-rpcs.types.test.ts checks every name and parameter here against the migrations.
//
// Who may call (admin_role_matrix: any active staff member at aal2): a signed-in staff member at aal2 whose role reads the wrapper's area (D7's table).
// Refusals are 42501 (HTTP 401/403); a bad argument is 22023 (HTTP 400).

import type { CatalogueReadFunctions } from "./database.catalogue-reads.types";
import type { CommercialReadFunctions } from "./database.commercial-reads.types";
import type { ActivityKind, LeadFilterArgs, LeadStatus, LeadType } from "./database.types";

/** A count map as the rollups store it: key (a colour, trim, device, site, country or city) to count. */
export type CountMap = Record<string, number>;

/** Inclusive day limits per wrapper (the migration's caps). */
export const READ_RPC_MAX_DAYS = {
  admin_analytics_brand_daily: 400,
  admin_analytics_period_totals: 400,
  admin_analytics_hourly_opens: 93,
  admin_analytics_weekday_hour_opens: 93,
  admin_analytics_lead_counts: 400,
  admin_analytics_car_daily: 400,
  admin_ops_traffic: 400,
  admin_ops_uptime: 120,
  admin_legacy_leads: 400,
  admin_audit_log: 400,
  admin_finance_invoice_totals: 400,
  admin_finance_credit_summary: 400,
  admin_finance_direct_costs: 400,
  admin_finance_revenue_by_product: 400,
  admin_finance_costs: 400,
} as const;

/** The area each wrapper reads (app_auth.require_staff(area, 'r')). */
export const READ_RPC_AREA = {
  admin_analytics_brand_daily: "analytics",
  admin_analytics_period_totals: "analytics",
  admin_analytics_hourly_opens: "analytics",
  admin_analytics_weekday_hour_opens: "analytics",
  admin_analytics_car_names: "analytics",
  admin_analytics_cars: "analytics",
  admin_analytics_car_daily: "analytics",
  admin_analytics_lead_counts: "analytics",
  admin_ngen_analytics: "analytics",
  admin_ops_traffic: "system",
  admin_ops_uptime: "system",
  admin_ops_failing_streaks: "system",
  admin_legacy_leads: "leads",
  admin_leads: "leads",
  admin_lead: "leads",
  admin_catalogue_crosswalk: "catalogue",
  admin_configurator_config_versions: "catalogue",
  admin_configurator_config: "catalogue",
  admin_catalogue_cars: "catalogue",
  admin_catalogue_car: "catalogue",
  admin_catalogue_sides: "catalogue",
  admin_ops_alerts: "system",
  admin_audit_log: "changes",
  admin_staff_accounts: "staff",
  admin_finance_invoice_totals: "finance",
  admin_finance_credit_summary: "finance",
  admin_finance_direct_costs: "finance",
  admin_finance_revenue_by_product: "finance",
  admin_finance_costs: "finance",
  admin_finance_exceptions: "finance",
  admin_finance_fx_rates: "finance",
  admin_invoices: "finance",
  admin_invoice: "finance",
  admin_clients: "clients",
  admin_client: "clients",
  admin_plans: "plans",
  admin_price_book: "prices",
} as const;

/** The most rows one call returns: admin_ops_alerts (default 10), admin_audit_log (default 50). */
export const ALERTS_MAX_LIMIT = 50;
export const AUDIT_LOG_MAX_LIMIT = 200;

/** The legacy systems the crosswalk maps (public.legacy_ids.system). */
export type LegacySystem = "nmesis" | "showcase";
/** What a crosswalk row maps (public.legacy_ids.kind). */
export type LegacyKind = "brand" | "model" | "trim" | "colour" | "interior" | "cdn_prefix";

/** A crosswalk row (admin_catalogue_crosswalk). Which ids are set depends on the kind. */
export interface CrosswalkRow {
  system: LegacySystem;
  kind: LegacyKind;
  legacy_key: string;
  brand_id: string;
  model_id: string | null;
  trim_id: string | null;
  vocabulary_id: string | null;
  created_at: string;
}

/** A configurator document version without its document (admin_configurator_config_versions). */
export interface ConfiguratorConfigVersionRow {
  id: string;
  brand_id: string;
  model_id: string;
  version: number;
  document_bytes: number;
  created_at: string;
  created_by: string | null;
  published_at: string | null;
}

/** One configurator document version (admin_configurator_config). */
export interface ConfiguratorConfigRow {
  id: string;
  brand_id: string;
  model_id: string;
  version: number;
  /** The configurator server's own document; its shape is checked by Zod at the boundary. */
  document: Record<string, unknown>;
  created_at: string;
  created_by: string | null;
  published_at: string | null;
}

/** admin_legacy_leads' page size: 1 to this (default 50); offset 0 to LEGACY_LEADS_MAX_OFFSET. */
export const LEGACY_LEADS_MAX_LIMIT = 200;
export const LEGACY_LEADS_MAX_OFFSET = 10000;

/** Where a legacy row comes from. Only the configurator's `ops.leads` today; bookings join later. */
export type LegacySource = "legacy-configurator";

/** A car's names as the current admin holds them (admin_analytics_car_names). Null: nobody filled it in. */
export interface CarNamesRow {
  brand_id: string;
  model_id: string;
  brand_name: string | null;
  model_name: string | null;
  model_name_ar: string | null;
}

/** One car of the configurator, by its ids there (admin_analytics_cars). One row, also when it serves two markets. */
export interface AnalyticsCarRow {
  brand_key: string;
  model_key: string;
  market_code: string | null;
  /** The Catalogue's car, and its brand's address there. */
  car_id: string;
  car_name: string;
  brand_slug: string;
  brand_name: string;
  /** Every market it serves; its opens can't be split by them. Absent before 20261231200000_car_markets.sql. */
  markets?: string[];
}

/** One car on one UTC day (admin_analytics_car_daily). Not opened that day: no row. */
export interface CarDailyRow extends BrandDailyRow {
  model_id: string;
}

/** How many requests of one kind one car had (admin_analytics_lead_counts). None: no row. */
export interface LeadCountRow {
  source: LegacySource;
  brand_id: string;
  model_id: string;
  kind: "test_drive" | "build_price";
  requests: number;
}

/** admin_ngen_analytics counts back from today, 1 to this many days (default 30). */
export const NGEN_MAX_DAYS = 120;

/** What one person made on one day with one tool, size and car. */
export interface NgenGroup {
  /** A Cairo day. */
  day: string;
  org: string;
  actor: string;
  /** N-Gen's own words for the step: a check or a plan is a step of a picture, not a picture. */
  action: string;
  tool: string | null;
  size: string | null;
  /** The longest side in pixels, only when the size wasn't kept. */
  wide: number | null;
  /** The brand and model as words: N-Gen keeps no car id. */
  car: string | null;
  n: number;
  tokens: number | null;
  /** What the AI services charged, and the part that was planning. Absent unless `money`. */
  usd?: number | null;
  plan_usd?: number | null;
}

/** A request that didn't finish. Its tokens were given back. */
export interface NgenFailure {
  at: string;
  org: string;
  actor: string;
  action: string;
  /** Null: not recorded (before 28 December 2026). */
  reason: string | null;
}

export interface NgenClient {
  /** The organisation's id, as in admin_clients. */
  id: string;
  /** Null unless `names`. */
  name: string | null;
  /** Our own work, never a client's. */
  internal: boolean;
  status: string | null;
  ends: string | null;
  /** Tokens used in the last seven days. */
  week: number;
  /** Of its own token period; null for our own organisation. */
  used: number | null;
  left: number | null;
  period_to: string | null;
}

/** N-Gen in production, over the last days (admin_ngen_analytics). */
export interface NgenAnalytics {
  days: number;
  /** Whether cost is in the answer: only for a role that may change finance (owner, finance). */
  money: boolean;
  /** Whether names are: only for a role that reads the clients area. */
  names: boolean;
  groups: NgenGroup[];
  /** The newest 500, over every client. */
  failed: NgenFailure[];
  clients: NgenClient[];
  /** People's names by `actor`. */
  people: Record<string, string>;
  /** A token at the cheapest top-up price. Absent unless `money`; null when no price is set. */
  token_usd?: number | null;
}

/** The configurator server's traffic in one hour, or one UTC day for more than two days (admin_ops_traffic). */
export interface TrafficRow {
  at: string;
  requests: number | null;
  problems: number | null;
  opens: number | null;
  /** The middle request, in milliseconds. Null: not recorded. */
  median_ms: number | null;
  /** The slowest 1 in 20; over a day, its worst hour. */
  slow_ms: number | null;
}

export interface BrandDailyRow {
  brand_id: string;
  day: string;
  opens: number;
  sessions: number;
  seen: number | null;
  used: number;
}

export interface PeriodTotalsRow {
  brand_id: string;
  model_id: string;
  opens: number;
  sessions: number;
  avg_seconds: number | null;
  rotations: number;
  interior_opens: number;
  colours: CountMap;
  trims: CountMap;
  devices: CountMap;
  top_sites: CountMap;
  countries: CountMap;
  cities: CountMap;
  seen: number | null;
  used: number;
  used_avg_seconds: number | null;
  used_timed_sessions: number;
}

export interface HourlyOpensRow {
  day: string;
  /** 0 to 23, local time. */
  hour: number;
  /** 0 is Sunday, as JavaScript's getDay(). */
  dow: number;
  brand_id: string;
  model_id: string;
  opens: number;
}

export interface WeekdayHourOpensRow {
  dow: number;
  hour: number;
  opens: number;
}

export interface UptimeRow {
  brand_id: string;
  model_id: string;
  checks: number;
  ok: number;
  percent: number | null;
}

export interface FailingStreakRow {
  brand_id: string;
  model_id: string;
  fails: number;
  since: string;
}

/**
 * One legacy lead (D22 = B): no consent record, read-only, never migrated or exported. Phone and
 * email come masked ("+*******01", "f***@***.com"); there is no raw value here (the audited
 * reveal is A9's). `type` and `status` are D12's words; `legacy_kind` and `legacy_status` are as
 * stored (a value D12 doesn't map comes back null in `type` or `status`).
 */
export interface LegacyLeadRow {
  source: LegacySource;
  /** The row's id in its own table, as text. */
  legacy_id: string;
  created_at: string;
  brand_id: string;
  model_id: string;
  trim_name: string | null;
  colour: string | null;
  type: "test_drive" | "quote" | null;
  status: "new" | "contacted" | "scheduled" | "closed" | null;
  legacy_kind: string;
  legacy_status: string;
  full_name: string;
  phone_masked: string;
  email_masked: string | null;
  city: string | null;
  preferred_date: string | null;
  /** The site the configurator was embedded on. */
  source_host: string | null;
  /** Whether staff wrote notes; the notes themselves are not returned. */
  has_notes: boolean;
  /** Always false: these rows carry no consent record. */
  consent_recorded: false;
  /** The rows matching the filters, before paging. */
  total_count: number;
}

/** One alert (ops.alerts), in the words it was written with. */
export interface AlertRow {
  id: number;
  at: string;
  kind: string;
  level: "info" | "warning" | "bad";
  title: string;
  /** null: none, or withheld (an amount or a person's details the caller may not see). */
  body: string | null;
  read: boolean;
}

/** One change-log row, under app_auth.read_audit_log()'s rules (ADR 0031, 0032). */
export interface AuditLogRow {
  id: number;
  /** null on a row written without a time (the column allows it). */
  at: string | null;
  /** The row's area, or an Nmesis row's own kind ("other" when it has none). */
  kind: string;
  /** null: an Nmesis row, which only the owner reads. */
  area: string | null;
  /** The person's id as text or "server"; on an Nmesis row, the name it was written with. */
  actor: string | null;
  actor_id: string | null;
  /** null unless the caller may read that person's profile. */
  actor_name: string | null;
  action: string;
  target: string | null;
  entity_type: string | null;
  entity_id: string | null;
  /** The brand's, model's or person's name today; null when unknown, gone or not the caller's to read. */
  entity_label: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  trace_id: string | null;
}

/** One staff member's sign-in account. Personal data: only roles that read the staff area get it. */
export interface StaffAccountRow {
  user_id: string;
  email: string | null;
  /** The last sign-in, or a later refresh of a session they still have; null: never. */
  last_active_at: string | null;
  /** pending: they have never signed in. */
  invite_status: "pending" | "accepted";
}

/** One cell of the role x area table (D7), with its plain names. In order: roles, then areas. */
export interface RoleMatrixRow {
  role: string;
  role_label: string;
  role_description: string;
  area: string;
  area_label: string;
  access: "rw" | "r" | "none";
}

/** admin_leads' page size: 1 to this (default 50); offset 0 to LEADS_MAX_OFFSET. */
export const LEADS_MAX_LIMIT = 100;
export const LEADS_MAX_OFFSET = 10000;

/** One new lead in the list (A9): the phone masked for every role, the owner included. */
export interface LeadListRow {
  id: string;
  created_at: string;
  full_name: string;
  phone_masked: string;
  city: string | null;
  type: LeadType;
  status: LeadStatus;
  market_code: string;
  brand_name: string;
  model_name: string | null;
  source: string | null;
}

/** Figures for the chosen market, whatever the other filters. Days are Cairo days. */
export interface LeadKpis {
  new_today: number;
  /** Types with none today are left out. */
  new_today_by_type: Partial<Record<LeadType, number>>;
  awaiting_first_contact: number;
  /** The last 7 days, today included, and the 7 before them. */
  test_drives_7_days: number;
  test_drives_7_days_before: number;
}

export interface LeadsPage {
  /** Leads the filters match, before paging, and how many different phone numbers they hold. */
  total: number;
  people: number;
  /** Whether the caller may export and change leads. */
  can_work: boolean;
  kpis: LeadKpis;
  leads: LeadListRow[];
}

export interface LeadTimelineRow {
  id: string;
  at: string;
  event: "captured" | ActivityKind;
  /** status_change only. */
  from: LeadStatus | null;
  to: LeadStatus | null;
  /** captured only. */
  source: string | null;
  /** A note's words: only for a caller who may work leads; for others note_withheld is true. */
  note: string | null;
  note_withheld: boolean;
  by_staff: boolean;
  /** Null for the system, and when the caller may not read that person's profile. */
  actor_name: string | null;
}

export interface LeadDetail extends LeadListRow {
  email_masked: string | null;
  trim_name: string | null;
  preferred_time: string | null;
  reference: string | null;
  consent_text_version: string;
  consent_at: string;
  can_work: boolean;
  /** Whether the caller may reveal the phone and email (20261231230000_lead_reveal_readers.sql). */
  can_reveal: boolean;
  /** The newest 200 entries, oldest first. */
  timeline: LeadTimelineRow[];
}

export interface DatabaseReadFunctions extends CommercialReadFunctions, CatalogueReadFunctions {
  admin_staff_accounts: { Args: Record<never, never>; Returns: StaffAccountRow[] };
  admin_role_matrix: { Args: Record<never, never>; Returns: RoleMatrixRow[] };
  admin_ops_alerts: {
    /** Newest first; 1 to ALERTS_MAX_LIMIT. */
    Args: { p_limit?: number };
    Returns: AlertRow[];
  };
  admin_audit_log: {
    /** Newest first. The period (Cairo days): both or neither. An actor or a kind needs one. */
    Args: {
      p_from?: string;
      p_to?: string;
      p_actor?: string;
      p_kind?: string;
      p_before_id?: number;
      p_limit?: number;
    };
    Returns: AuditLogRow[];
  };
  admin_analytics_brand_daily: {
    Args: { p_from: string; p_to: string; p_brand?: string };
    Returns: BrandDailyRow[];
  };
  admin_analytics_period_totals: {
    Args: { p_from: string; p_to: string; p_brand?: string };
    Returns: PeriodTotalsRow[];
  };
  admin_analytics_hourly_opens: {
    Args: { p_from: string; p_to: string; p_brand?: string };
    Returns: HourlyOpensRow[];
  };
  admin_analytics_weekday_hour_opens: {
    Args: { p_from: string; p_to: string; p_brand?: string; p_model?: string };
    Returns: WeekdayHourOpensRow[];
  };
  admin_analytics_car_names: { Args: Record<never, never>; Returns: CarNamesRow[] };
  admin_analytics_cars: { Args: Record<never, never>; Returns: AnalyticsCarRow[] };
  admin_analytics_car_daily: {
    /** UTC days. Ask page by page: the API gives at most 1,000 rows at a time. */
    Args: { p_from: string; p_to: string; p_brand?: string; p_model?: string };
    Returns: CarDailyRow[];
  };
  /** Null where N-Gen keeps no figures (a preview or local database). */
  admin_ngen_analytics: {
    Args: { p_days?: number; p_org_id?: string };
    Returns: NgenAnalytics | null;
  };
  admin_analytics_lead_counts: {
    /** UTC days. */
    Args: { p_from: string; p_to: string; p_brand?: string };
    Returns: LeadCountRow[];
  };
  admin_ops_traffic: {
    /** UTC days. By hour for one or two, by day for more. */
    Args: { p_from: string; p_to: string };
    Returns: TrafficRow[];
  };
  admin_ops_uptime: {
    Args: { p_from: string; p_to: string; p_brand?: string };
    Returns: UptimeRow[];
  };
  admin_ops_failing_streaks: {
    Args: { p_min_fails: number; p_brand?: string };
    Returns: FailingStreakRow[];
  };
  admin_legacy_leads: {
    Args: { p_from: string; p_to: string; p_brand?: string; p_limit?: number; p_offset?: number };
    Returns: LegacyLeadRow[];
  };
  admin_leads: {
    /** Newest first. */
    Args: LeadFilterArgs & { p_limit?: number; p_offset?: number };
    Returns: LeadsPage;
  };
  admin_lead: {
    Args: { p_id: string };
    Returns: LeadDetail;
  };
  admin_catalogue_crosswalk: {
    Args: { p_brand_id: string; p_model_id?: string };
    Returns: CrosswalkRow[];
  };
  admin_configurator_config_versions: {
    /** Newest first, at most 200. */
    Args: { p_model_id: string };
    Returns: ConfiguratorConfigVersionRow[];
  };
  admin_configurator_config: {
    /** The given version, or the newest when omitted; no row when there is none. */
    Args: { p_model_id: string; p_version?: number };
    Returns: ConfiguratorConfigRow[];
  };
}
