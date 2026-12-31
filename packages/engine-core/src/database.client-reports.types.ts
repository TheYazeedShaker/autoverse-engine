// A client's monthly report (supabase/migrations/20261231480000_client_reports.sql). The writes are in
// database.types.ts, with admin-mutate's others.

/** Longest texts, as the database checks them. */
export const REPORT_LENGTHS = { note: 600, subject: 200, line: 300 } as const;
export const REPORT_LINES_MAX = 6;

export type ReportLang = "en" | "ar";

/** One car of the client's. Its brand and model are the configurator's own ids. */
export interface ReportCar {
  brand: string;
  model: string;
  name: string | null;
  name_ar: string | null;
  market: string | null;
  used: number;
  used_before: number | null;
  seconds: number | null;
  test_drives: number;
  /** The colour picked most, by its id. */
  colour: string | null;
}

/** "other": names with too few visits to say, or past the first ones. "unknown": it wasn't recorded. */
export type ReportNames = Record<string, number>;

/**
 * Visits to a client's cars. Everything "before" is null when that month wasn't all recorded. The parts from `days` on
 * are missing under 50 used visits.
 */
export interface ReportCars {
  used: number;
  used_before: number | null;
  seen: number;
  /** Per used visit. */
  seconds: number | null;
  seconds_before: number | null;
  test_drives: number | null;
  test_drives_before: number | null;
  /** null: the client has no car with a visit, a request or a configurator. */
  list: ReportCar[] | null;
  days?: number[];
  days_before?: number[] | null;
  countries?: ReportNames;
  cities?: ReportNames;
  sites?: ReportNames;
  devices?: ReportNames;
  colours?: ReportNames;
  trims?: ReportNames;
}

export interface ReportNgen {
  pictures: number;
  pictures_before: number;
  tokens: number;
  people: number;
  cars: ReportNames;
  days: number[];
  /** Tokens, when this was worked out. */
  left: number | null;
  used: number | null;
  period_to: string | null;
}

export interface ReportFigures {
  format: 1;
  cars: ReportCars | null;
  ngen: ReportNgen | null;
}

/**
 * asked: claimed, and it never left. taken: the configurator server has it. unknown: nobody can say whether it
 * arrived, until a person does. failed: a draft again, unless it reached somebody another time.
 */
export type ReportSendState = "asked" | "taken" | "sent" | "failed" | "unknown";

export interface ReportRow {
  org_id: string;
  name: string;
  plan_name: string | null;
  state: "draft" | "sent";
  has_note: boolean;
  has_address: boolean;
  sent_at: string | null;
  send_state: ReportSendState | null;
}

export interface ReportToCheck {
  client: { id: string; name: string; name_ar: string | null };
  month: string;
  /** The month is over in Cairo, so it can be sent. */
  ready: boolean;
  gets_report: boolean;
  may_change: boolean;
  lang: ReportLang;
  note: string | null;
  state: "draft" | "sent";
  sent_at: string | null;
  sent_by: string | null;
  /** Goes back with every change; null while nobody has written or sent anything. */
  updated_at: string | null;
  /** Whom it may go to, the client's contacts first. */
  addresses: string[];
  send: {
    id: string;
    state: ReportSendState;
    sent_to: string;
    asked_at: string;
    asked_by: string | null;
    finished_at: string | null;
    link_ends_at: string | null;
  } | null;
  figures: ReportFigures;
  /** Goes back with a sending, so what is sent is what was looked at. */
  figures_mark: string;
}

/** What the private link gives. */
export interface ReportByLink {
  client: { name: string; name_ar: string | null };
  month: string;
  lang: ReportLang;
  note: string | null;
  figures: ReportFigures;
  sent_at: string;
  link_ends_at: string;
}

export interface ClientReportReadFunctions {
  admin_client_reports: { Args: { p_month: string }; Returns: ReportRow[] };
  admin_client_report: { Args: { p_org_id: string; p_month: string }; Returns: ReportToCheck };
  /** anon only, and null for any key that doesn't open one. */
  client_report_by_link: { Args: { p_key: string }; Returns: ReportByLink | null };
}
