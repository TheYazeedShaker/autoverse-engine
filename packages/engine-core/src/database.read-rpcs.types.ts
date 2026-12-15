// The staff read RPCs (PostgREST `/rest/v1/rpc/<name>`) over the analytics and ops functions, from
// supabase/migrations/20261216120000_staff_read_wrappers.sql (A5, DB-3).
//
// HAND-WRITTEN, like database.types.ts, in the shape `supabase gen types typescript` writes under
// `Database["public"]["Functions"]`: `Args` by parameter name (a parameter with a default is
// optional), `Returns` as the function returns it (a set-returning function: an array of rows).
// Dates are `YYYY-MM-DD` strings; `bigint` and `numeric` come back from PostgREST as JSON numbers.
// database.read-rpcs.types.test.ts checks every name and parameter here against the migration.
//
// Who may call: a signed-in staff member at aal2 whose role reads the wrapper's area (D7's table).
// Refusals are 42501 (HTTP 401/403); a bad argument is 22023 (HTTP 400).

/** A count map as the rollups store it: key (a colour, trim, device, site, country or city) to count. */
export type CountMap = Record<string, number>;

/** Inclusive day limits per wrapper (the migration's caps). */
export const READ_RPC_MAX_DAYS = {
  admin_analytics_brand_daily: 400,
  admin_analytics_period_totals: 400,
  admin_analytics_hourly_opens: 93,
  admin_analytics_weekday_hour_opens: 93,
  admin_ops_uptime: 120,
} as const;

/** The area each wrapper reads (app_auth.require_staff(area, 'r')). */
export const READ_RPC_AREA = {
  admin_analytics_brand_daily: "analytics",
  admin_analytics_period_totals: "analytics",
  admin_analytics_hourly_opens: "analytics",
  admin_analytics_weekday_hour_opens: "analytics",
  admin_ops_uptime: "system",
  admin_ops_failing_streaks: "system",
} as const;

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

export interface DatabaseReadFunctions {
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
  admin_ops_uptime: {
    Args: { p_from: string; p_to: string; p_brand?: string };
    Returns: UptimeRow[];
  };
  admin_ops_failing_streaks: {
    Args: { p_min_fails: number; p_brand?: string };
    Returns: FailingStreakRow[];
  };
}
