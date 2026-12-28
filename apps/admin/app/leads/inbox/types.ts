import type { LeadType } from "@autoverse/types";
import type { LeadStatus } from "../lead-words";

// The new leads' screens (A9): the inbox (lead-inbox.tsx), one lead (lead-detail.tsx) and the export
// file (csv.ts). They are built and tested, and NOT CONNECTED: no page renders them yet.
//
// Why. New leads live in public.leads, which the admin can't read: no migration grants it to staff, and
// its rows hold full phones and emails. The screens need role-checked functions in the database, in
// their own PR first (CLAUDE.md rule C): a masked list with its counts, one masked lead with its
// timeline, a reveal and an export that each write an audit entry, a status change and a note. The
// types below are what the screens expect those to give them.
//
// Whoever connects them keeps two rules: a full phone or email reaches the browser only as the answer
// to a reveal or an export, never in a page's data; and `canWork` comes from the database's answer for
// the leads area with write access (owner and operations today), never from a role's name.

export interface LeadListItem {
  id: string;
  name: string;
  phoneMasked: string;
  city: string | null;
  type: LeadType;
  model: string | null;
  source: string | null;
  status: LeadStatus;
  createdAt: string;
}

export interface InboxKpis {
  newToday: number;
  /** Today's new leads by type, the types with none left out. */
  newTodayByType: { type: LeadType; count: number }[];
  awaitingFirstContact: number;
  testDrivesThisWeek: number;
  testDrivesLastWeek: number;
}

export interface TimelineEntry {
  id: string;
  at: string;
  text: string;
  /** Who did it; null for the system. */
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

/** `reason` is a sentence for the person: why nothing was shown or saved. */
export type Failed = { ok: false; reason: string };
export type SaveResult = { ok: true } | Failed;
export type RevealResult = { ok: true; value: string } | Failed;
export type ExportResult = { ok: true; csv: string; people: number; fileName: string } | Failed;

export interface LeadActions {
  reveal: (leadId: string, field: ContactField) => Promise<RevealResult>;
  setStatus: (leadId: string, status: LeadStatus) => Promise<SaveResult>;
  addNote: (leadId: string, note: string) => Promise<SaveResult>;
}
