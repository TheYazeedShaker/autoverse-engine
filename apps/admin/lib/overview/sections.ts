import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AUTH_TIMEOUT_MS } from "../auth/config";
import type { StaffMember } from "../auth/decide";
import type { Logger } from "../log";
import { ifAllowed, mayRead, rowsOf, type Loaded } from "./read";

// The Overview's Alerts and Recent activity (A6), through public.admin_ops_alerts (area system) and
// public.admin_audit_log (area changes). The database decides which rows and which words the person
// gets; nothing is filtered here. A database without the functions yet hides the section, the same as
// an area the person can't read.

const id = z.number().int();
const text = z.string().nullable();
const values = z.record(z.string(), z.unknown()).nullable();

const Alerts = z.array(
  z.object({
    id,
    at: z.string(),
    level: z.enum(["info", "warning", "bad"]),
    title: z.string(),
    body: text,
    read: z.boolean(),
  }),
);
/** The change log's rows, as the Overview and the audit trail (/changes) read them. */
export const ChangeRows = z.array(
  z.object({
    id,
    at: text,
    area: text,
    actor: text,
    actor_id: text,
    actor_name: text,
    action: z.string(),
    target: text,
    entity_type: text,
    entity_id: text,
    entity_label: text,
    before: values,
    after: values,
  }),
);
export type Alert = z.infer<typeof Alerts>[number];
export type Change = z.infer<typeof ChangeRows>[number];

/** The function's own cap: read whole, so the unread count is right up to it. */
export const ALERTS_READ = 50;
export const CHANGES_SHOWN = 5;

export interface OverviewSections {
  alerts: Loaded<Alert[]>;
  changes: Loaded<Change[]>;
}

function loaded<T>(rows: T[] | "missing" | null): Loaded<T[]> {
  if (rows === "missing") return { state: "hidden" };
  return rows ? { state: "ok", data: rows } : { state: "failed" };
}

/** The alerts themselves; the database refuses a person who may not read the area system. */
export const readAlerts = async (supabase: SupabaseClient, log: Logger): Promise<Loaded<Alert[]>> =>
  loaded(
    await rowsOf(
      "alerts",
      Alerts,
      log,
      async () =>
        await supabase
          .rpc("admin_ops_alerts", { p_limit: ALERTS_READ })
          .retry(false)
          .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
      "missing" as const,
    ),
  );

export async function readSections(
  supabase: SupabaseClient,
  staff: StaffMember,
  log: Logger,
  alertsOnce: () => Promise<Loaded<Alert[]>> = () => readAlerts(supabase, log),
): Promise<OverviewSections> {
  const [system, changesArea] = await Promise.all([
    mayRead(supabase, staff, "system", log),
    mayRead(supabase, staff, "changes", log),
  ]);
  const [alerts, changes] = await Promise.all([
    ifAllowed(system, alertsOnce),
    ifAllowed(changesArea, async () =>
      loaded(
        await rowsOf(
          "changes",
          ChangeRows,
          log,
          async () =>
            await supabase
              .rpc("admin_audit_log", { p_limit: CHANGES_SHOWN })
              .retry(false)
              .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
          "missing" as const,
        ),
      ),
    ),
  ]);
  log("info", "overview_sections_read", { alerts: alerts.state, changes: changes.state });
  return { alerts, changes };
}
