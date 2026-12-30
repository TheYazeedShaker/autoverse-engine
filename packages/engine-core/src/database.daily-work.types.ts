// The older requests and the alerts, as staff may change them
// (supabase/migrations/20261231240000_daily_work.sql). The writes themselves are in database.types.ts, with
// admin-mutate's others.

import type { LegacyLeadStatus } from "./database.types";

export const LEGACY_LEAD_STATUSES = [
  "new",
  "contacted",
  "scheduled",
  "closed",
] as const satisfies readonly LegacyLeadStatus[];

/** The most alerts one call marks: what admin_ops_alerts gives at most. */
export const ALERTS_MARK_MAX = 50;

export interface LegacyLeadTimelineRow {
  id: string;
  at: string;
  event: "status_change" | "note";
  from: LegacyLeadStatus | null;
  to: LegacyLeadStatus | null;
  /** Null, with note_withheld true, for a caller who may not change leads. */
  note: string | null;
  note_withheld: boolean;
  /** Null when the caller may not read staff names, or the person is gone. */
  actor_name: string | null;
}

/** One older request (ops.leads). It kept no record of consent, so it is never moved (D22), and its export says so. */
export interface LegacyLead {
  id: number;
  created_at: string;
  brand_id: string;
  model_id: string;
  trim_name: string | null;
  colour: string | null;
  type: "test_drive" | "quote" | null;
  status: LegacyLeadStatus;
  full_name: string;
  phone_masked: string;
  email_masked: string | null;
  city: string | null;
  preferred_date: string | null;
  source_host: string | null;
  /** The visitor's other answers: free text, so only for a caller who may change leads. */
  answers: string | null;
  answers_withheld: boolean;
  can_work: boolean;
  can_reveal: boolean;
  /** The newest 200 entries, oldest first. */
  timeline: LegacyLeadTimelineRow[];
}

export interface DailyWorkReadFunctions {
  admin_legacy_lead: { Args: { p_id: number }; Returns: LegacyLead };
}
