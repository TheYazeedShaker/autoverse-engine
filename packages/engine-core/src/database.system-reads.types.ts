// What the System page's reads return (supabase/migrations/20261231190000_system_reads.sql). For staff whose
// role reads the system area, at aal2: owner, operations and tech. Refusals are 42501, a bad number of days 22023.
//
// An email address, and the city somebody signed in from, is null for a role that doesn't read the staff area
// (`emails` is false); a client's name is null for one that doesn't read clients (`names` is false).

export type OpenProblemKind = "drop" | "silent" | "spike" | "problems" | "pictures";

/** Unusual activity that is still open and that nobody put away. "problems" is the server, with no car. */
export interface OpenProblemRow {
  id: number;
  at: string;
  kind: OpenProblemKind;
  brand_id: string | null;
  model_id: string | null;
}

/** One car's picture checks, oldest day first (Cairo days). A day with no check isn't there. */
export interface UptimeDailyRow {
  brand_id: string;
  model_id: string;
  days: { day: string; checks: number; ok: number }[];
}

export interface AlertSettings {
  emails: boolean;
  /** A pause whose day has passed is over, and says false. */
  paused: boolean;
  until: string | null;
  /** Only the switches somebody has set. Every other kind is on. */
  kinds: Record<string, boolean>;
  recipients: {
    address: string | null;
    on: boolean;
    /** Null for every kind. */
    kinds: string[] | null;
    /** They took themselves off, from the link in an email. */
    left: boolean;
  }[];
}

export type SignInFlag = "country" | "many_refused" | "no_access";
export type SignInKind = "signed_in" | "seen" | "refused" | "no_access";

interface SignInPerson {
  at: string;
  email: string | null;
  /** The address has an account. */
  known: boolean;
  staff: boolean;
  org_id: string | null;
  org: string | null;
  country: string | null;
  city: string | null;
  device: string | null;
}

export interface NgenSignIns {
  days: number;
  emails: boolean;
  names: boolean;
  counts: Record<SignInKind, number>;
  /** Every one nobody has answered, whatever the period: one for each reason, person and country. */
  questions: (SignInPerson & { flag: SignInFlag; times: number; expected: string[] })[];
  /** The period's newest 200. */
  sign_ins: (SignInPerson & {
    kind: SignInKind;
    method: "password" | "link" | "code" | null;
    flag: SignInFlag | null;
    review: "fine" | "signed_out" | null;
  })[];
  clients: { id: string; name: string | null; countries: string[] }[];
}

export interface SystemReadFunctions {
  admin_ops_open_problems: { Args: Record<string, never>; Returns: OpenProblemRow[] };
  /** The last p_days Cairo days, 1 to 31 (14). One row a car. */
  admin_ops_uptime_daily: { Args: { p_days?: number }; Returns: UptimeDailyRow[] };
  admin_ops_alert_settings: { Args: Record<string, never>; Returns: AlertSettings };
  /** The last p_days, 1 to 90 (7). Null where N-Gen's tables don't exist. */
  admin_ngen_sign_ins: { Args: { p_days?: number }; Returns: NgenSignIns | null };
}
