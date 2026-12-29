import type { LeadType } from "@autoverse/types";
import type { LeadStatus } from "../lead-words";
import type { InboxFilters } from "./query";

// What the inbox's screens show and do (A9). Two rules hold everywhere here: a full phone or email
// reaches the browser only as the answer to a reveal or an export, never in a page's data; and the
// controls for working a lead are given only when the database says the person may (can_work).

export interface InboxKpis {
  newToday: number;
  /** Today's new leads by type, the types with none left out. */
  newTodayByType: { type: LeadType; count: number }[];
  awaitingFirstContact: number;
  /** The last 7 days, today included, and the 7 before them. */
  testDrives: number;
  testDrivesBefore: number;
}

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

export interface LeadDetailView extends LeadListItem {
  emailMasked: string | null;
  trim: string | null;
  preferredTime: string | null;
  reference: string | null;
  consentAt: string;
  consentVersion: string;
  timeline: TimelineEntry[];
}

export type ContactField = "phone" | "email";

/** `reason` is a sentence for the person. `unconfirmed`: it may have happened. */
export type Failed = { ok: false; reason: string; unconfirmed?: boolean };
export type SaveResult = { ok: true } | Failed;
export type RevealResult = { ok: true; value: string } | Failed;
export type ExportResult =
  { ok: true; csv: string; people: number; leads: number; fileName: string } | Failed;

/** What an export is asked for: the filters on the screen, and the top bar's market. */
export interface ExportRequest extends InboxFilters {
  market: string | null;
}

export interface LeadActions {
  reveal: (leadId: string, field: ContactField) => Promise<RevealResult>;
  setStatus: (leadId: string, status: LeadStatus) => Promise<SaveResult>;
  addNote: (leadId: string, note: string) => Promise<SaveResult>;
}
