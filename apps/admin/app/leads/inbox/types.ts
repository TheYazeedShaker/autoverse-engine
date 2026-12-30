import type { LeadType } from "@autoverse/types";
import type { LeadStatus } from "../lead-words";
import type { LeadFilters } from "../query";

// What the inbox's screens show and do (A9). Two rules hold everywhere here: a full phone or email
// reaches the browser only as the answer to a reveal or an export, never in a page's data; and the
// controls are given only when the database says the person may: can_reveal for a phone or email,
// can_work for the rest.

export interface LeadListItem {
  id: string;
  name: string;
  phoneMasked: string;
  city: string | null;
  type: LeadType;
  brand: string;
  model: string | null;
  source: string | null;
  status: LeadStatus;
  createdAt: string;
}

export interface TimelineEntry {
  id: string;
  at: string;
  text: string;
  /** Who did it, as far as the person may know; null for the system. */
  who: string | null;
}

/** A lead's page, of either kind. An older request kept no consent and says less. */
export interface LeadDetailView extends Omit<LeadListItem, "type"> {
  type: LeadType | null;
  emailMasked: string | null;
  trim: string | null;
  preferredTime: string | null;
  reference: string | null;
  /** null: nothing was recorded. */
  consent: { at: string; version: string } | null;
  /** An older request's other answers, or that there are some this role can't read. */
  answers?: { text: string } | "withheld" | null;
  timeline: TimelineEntry[];
}

export type ContactField = "phone" | "email";

/** `reason` is a sentence for the person. `unconfirmed`: it may have happened. */
export type Failed = { ok: false; reason: string; unconfirmed?: boolean };
export type SaveResult = { ok: true } | Failed;
export type RevealResult = { ok: true; value: string } | Failed;
export type ExportResult =
  | {
      ok: true;
      csv: string;
      people: number;
      leads: number;
      fileName: string;
      /** One of the two lists isn't in the file, and why. */
      missing: string | null;
    }
  | Failed;

/** The new leads to export, by the filters their export has; the market is the top bar's. */
export interface NewLeadsRequest extends Pick<LeadFilters, "type" | "status" | "from" | "to"> {
  market: string | null;
}
/** What an export is asked for: what the list shows. Null or none: that list has nothing in it. */
export interface ExportRequest {
  fresh: NewLeadsRequest | null;
  /** The older requests, by their numbers. */
  older: number[];
}

export type Reveal = (leadId: string, field: ContactField) => Promise<RevealResult>;

export interface LeadActions {
  setStatus: (leadId: string, status: LeadStatus) => Promise<SaveResult>;
  addNote: (leadId: string, note: string) => Promise<SaveResult>;
}
