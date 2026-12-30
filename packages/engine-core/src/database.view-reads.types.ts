// What the reads behind the admin's last view items return (supabase/migrations/20261231210000_view_reads.sql).
// Refusals are 42501, a bad argument 22023. Colours and trims are in admin_analytics_period_totals.

/** Openings of one interior, most first. Null for those that didn't say which. */
export interface InteriorRow {
  interior: string | null;
  opens: number;
}

interface LiveOpens {
  /** When the minute or the hour starts. One with no opens isn't there. */
  at: string;
  brand_id: string;
  model_id: string;
  opens: number;
}

export interface LiveAnalytics {
  now: string;
  /** The first of the 60 minutes, and of the 24 hours. */
  minutes_from: string;
  hours_from: string;
  /** The last thing any visitor did in the 24 hours; null when nobody did anything. */
  newest: string | null;
  minutes: LiveOpens[];
  hours: LiveOpens[];
}

/** As the current admin last kept Amazon's answer: `at` says when, which can be another month. */
export interface AwsBudget {
  at: string;
  /** Null when Amazon didn't give the budget. */
  budget: {
    currency: string | null;
    amount: number | null;
    spent: number | null;
    forecast: number | null;
  } | null;
  /** The month's cost so far; `to` is not included. */
  month: {
    currency: string | null;
    from: string | null;
    to: string | null;
    total: number | null;
  } | null;
}

/** Our staff as a whole may open this client's N-Gen until then. */
export interface SupportAccess {
  org_id: string;
  until: string;
}

/** Past the plan is used > allowed. Websites aren't here: the database doesn't have them. */
export interface ClientLimitRow {
  org_id: string;
  feature_key: "configurator.cars_max" | "studio.seats";
  used: number;
  allowed: number;
}

export interface ViewReadFunctions {
  /** The analytics area. UTC days, at most INTERIORS_MAX_DAYS. One car, by the configurator's own ids. */
  admin_analytics_interiors: {
    Args: { p_from: string; p_to: string; p_brand: string; p_model: string };
    Returns: InteriorRow[];
  };
  /** The analytics area. */
  admin_analytics_live: { Args: Record<string, never>; Returns: LiveAnalytics };
  /** The finance area. Null when nothing was ever kept. */
  admin_finance_aws_budget: { Args: Record<string, never>; Returns: AwsBudget | null };
  /** The clients area. Null where N-Gen isn't set up. */
  admin_client_support_access: { Args: Record<string, never>; Returns: SupportAccess[] | null };
  /** The clients area. */
  admin_client_limits: { Args: Record<string, never>; Returns: ClientLimitRow[] };
}

export const INTERIORS_MAX_DAYS = 93;
