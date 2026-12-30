import type { LeadType } from "@autoverse/types";
import { leadsCopy } from "./copy";

// The one lead model's words (D12), shared by the list and a lead's page: the
// approved design's labels for the types and statuses the database holds.

export const LEAD_STATUSES = [
  "new",
  "contacted",
  "scheduled",
  "qualified",
  "won",
  "lost",
  "closed",
] as const;
/** The ones an older request can have. */
export const OLDER_STATUSES = [
  "new",
  "contacted",
  "scheduled",
  "closed",
] as const satisfies readonly LeadStatus[];
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export type BadgeTone = "info" | "success" | "warning" | "neutral";

export const TYPE_WORDS: Record<LeadType, { label: string; tone: BadgeTone }> = {
  test_drive: { label: "Test drive", tone: "info" },
  quote: { label: "Quote", tone: "success" },
  contact: { label: "Contact", tone: "neutral" },
  whatsapp: { label: "WhatsApp", tone: "neutral" },
  reserve: { label: "Reserve", tone: "warning" },
  interest: { label: "Waitlist", tone: "neutral" },
};

export const STATUS_WORDS: Record<LeadStatus, { label: string; tone: BadgeTone }> = {
  new: { label: "New", tone: "warning" },
  contacted: { label: "Contacted", tone: "info" },
  scheduled: { label: "Scheduled", tone: "info" },
  qualified: { label: "Qualified", tone: "success" },
  won: { label: "Won", tone: "success" },
  lost: { label: "Lost", tone: "neutral" },
  closed: { label: "Closed", tone: "neutral" },
};

/** In the list a new lead says what is to be done about it. */
export const statusInList = (status: LeadStatus): { label: string; tone: BadgeTone } =>
  status === "new" ? { ...STATUS_WORDS.new, label: leadsCopy.waiting } : STATUS_WORDS[status];
