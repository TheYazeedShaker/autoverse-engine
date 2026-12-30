// Unusual activity somebody put away (supabase/migrations/20261231250000_unusual_activity.sql). The writes are in
// database.types.ts, with admin-mutate's others.

import type { OpenProblemRow } from "./database.system-reads.types";

/** The most rows one call puts away or brings back: what the two lists give at most. */
export const PROBLEMS_CHANGE_MAX = 200;

/** Still open, and off everybody's list until somebody brings it back. */
export interface PutAwayProblemRow extends OpenProblemRow {
  put_away_at: string;
  /** Null for a role that doesn't read the staff area. */
  put_away_by: string | null;
}

export interface UnusualActivityReadFunctions {
  admin_ops_put_away_problems: { Args: Record<string, never>; Returns: PutAwayProblemRow[] };
}
