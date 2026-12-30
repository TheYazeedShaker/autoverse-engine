// The bell's notifications for each role (supabase/migrations/20261231320000_role_notifications.sql). The mark is
// in database.types.ts, with admin-mutate's others.

/** What one read gives at most, and one call marks. */
export const NOTIFICATIONS_MAX = 50;

export type NotificationKind =
  "lead_new" | "lead_waiting" | "invoice_late" | "tokens_low" | "tokens_out" | "brochure_check";

/** Newest first. A column that says nothing about a kind is null. Never a requester's name, phone or email. */
export interface NotificationRow {
  key: string;
  kind: NotificationKind;
  at: string;
  /** Also goes by email: a lead that waits, and no tokens left. */
  urgent: boolean;
  /** By this person. */
  read: boolean;
  /** What the Leads page opens it by: an id, or "older-12". */
  lead: string | null;
  model_id: string | null;
  brand: string | null;
  car: string | null;
  market: string | null;
  lead_type: string | null;
  /** Null too when what was typed has a number in it. */
  city: string | null;
  org_id: string | null;
  client: string | null;
  tokens_left: number | null;
  /** The tokens' last day, or the day an invoice was due. Null where there is none. */
  until: string | null;
  /** New tokens come after `until`. False on a trial. */
  renews: boolean | null;
  invoice_number: string | null;
  /** A brochure that is live and was changed since; false: it looks complete and isn't live. */
  changed_since: boolean | null;
}

export interface NotificationReadFunctions {
  admin_notifications: { Args: Record<string, never>; Returns: NotificationRow[] };
}
