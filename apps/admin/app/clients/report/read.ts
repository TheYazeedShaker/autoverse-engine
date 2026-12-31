import type { SupabaseClient } from "@supabase/supabase-js";
import { readCommercial } from "../../../lib/commercial/read";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../../lib/flags";
import type { Logger } from "../../../lib/log";
import { firstDay } from "./month";
import { ReportRows, ReportToCheck } from "./shape";

// The report's reads (20261231480000_client_reports.sql), for whoever reads clients.

export const reportsOn = () => isFlagEnabled(FLAGS.adminClientReports, ADMIN_DISTINCT_ID);

export const readReports = (supabase: SupabaseClient, month: string, log: Logger) =>
  readCommercial(
    "admin_client_reports",
    ReportRows,
    log,
    async (deadline) =>
      await supabase
        .rpc("admin_client_reports", { p_month: firstDay(month) })
        .retry(false)
        .abortSignal(deadline),
  );

export const readReport = (supabase: SupabaseClient, id: string, month: string, log: Logger) =>
  readCommercial(
    "admin_client_report",
    ReportToCheck,
    log,
    async (deadline) =>
      await supabase
        .rpc("admin_client_report", { p_org_id: id, p_month: firstDay(month) })
        .retry(false)
        .abortSignal(deadline),
  );
