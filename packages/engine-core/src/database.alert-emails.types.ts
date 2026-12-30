// Alert emails, as staff may change them (supabase/migrations/20261231260000_alert_emails.sql). The writes are in
// database.types.ts, with admin-mutate's others.

import type { AlertKind } from "./database.types";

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
