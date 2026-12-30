import type { StaffLinkAccess, StaffLinkGroup } from "./database.types";

// The read of the links we hand out (20261231290000_staff_links.sql). Hand-written; the test beside it checks it
// against the SQL. The writes are in DatabaseFunctions.

export interface StaffLinkRow {
  id: string;
  group: StaffLinkGroup;
  name: string;
  purpose: string;
  audience: string;
  /** Two-letter codes. */
  languages: string[];
  url: string;
  access: StaffLinkAccess;
  /** Taken down by us. */
  offline: boolean;
  /** True only in the answer to somebody who may change links. */
  hidden: boolean;
  /** Who sees it besides those who may change links; null: everybody, or the reader isn't told. */
  roles: string[] | null;
  /** The pages of Analytics' "Our pages" that count it: "profile", "pitch intro". */
  counted_as: string | null;
  /** To send back with a change, exactly as given. */
  updated_at: string;
  /** Null: never checked at this address. */
  check_ok: boolean | null;
  checked_at: string | null;
}

export interface StaffLinks {
  can_change: boolean;
  links: StaffLinkRow[];
}

export interface StaffLinkReadFunctions {
  admin_staff_links: { Args: Record<never, never>; Returns: StaffLinks };
}
