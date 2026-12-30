// The one-button import's functions (A11: supabase/migrations/20261231110000_catalogue_import.sql). The
// owner's three run as the signed-in person: a superadmin at aal2, every refusal 42501. The links are for
// every role that reads the catalogue. Asking and
// approving are staff writes, so they go through admin-mutate like the others. The job worker's two are
// the service role's.

export type CatalogueImportStatus =
  "checking" | "ready" | "empty" | "failed" | "replaced" | "imported";

/** The newest check, or null when there has been none. */
export interface CatalogueImport {
  id: string;
  /** ready: its plan waits for an answer. empty: nothing to import. replaced: a newer check was asked for. */
  status: CatalogueImportStatus;
  /** Why it failed: a short code. `job_ended` when the job gave up without an answer. */
  reason: string | null;
  requested_at: string;
  requested_by: string | null;
  checked_at: string | null;
  /** The commit of the data files it read. */
  source_commit: string | null;
  /** What the owner approves: the name of exactly this plan. */
  plan_name: string | null;
  /** The planner's report: its counts and its lists. */
  report: Record<string, unknown> | null;
  approved_at: string | null;
  approved_by: string | null;
  last_imported_at: string | null;
}

/**
 * Where a car is in today's configurator: a row for each configurator, the main one first. Its live address
 * is made from these names, never from the Engine's brand and car names.
 */
export interface CatalogueLinkRow {
  model_id: string;
  /** The configurator's own market there. Null when nobody has said which. */
  market_code: string | null;
  is_main: boolean;
  brand_key: string;
  model_key: string;
  brand_name: string;
  model_name: string;
  /** Every market it serves; empty when not known. Absent before 20261231200000_car_markets.sql. */
  markets?: string[];
}

export interface CatalogueImportStaffFunctions {
  /** Every car, or one. For everyone who reads the catalogue. */
  admin_catalogue_links: { Args: { p_model_id?: string }; Returns: CatalogueLinkRow[] };
  /** PT409 while a check is under way. */
  admin_catalogue_import_check: {
    Args: { p_trace_id?: string };
    Returns: { id: string; status: "checking" };
  };
  admin_catalogue_import: { Args: Record<never, never>; Returns: CatalogueImport | null };
  /** PT409: another plan, a replaced check, or cars that changed since it. Then nothing is written. */
  admin_catalogue_import_approve: {
    Args: { p_id: string; p_plan_name: string; p_trace_id?: string };
    Returns: { id: string; status: "imported" };
  };
}

export interface CatalogueImportWorkerFunctions {
  catalogue_import_snapshot: {
    Args: Record<never, never>;
    Returns: { hash: string; snapshot: Record<string, unknown> };
  };
  /** The first answer stays: storing again returns the status the check already has. */
  catalogue_import_store: {
    Args: { p_id: string; p_result: Record<string, unknown> };
    Returns: CatalogueImportStatus;
  };
}
