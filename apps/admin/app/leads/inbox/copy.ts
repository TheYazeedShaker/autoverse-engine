import type { LeadType } from "@autoverse/types";

const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;

// The new leads' words (A9), as the approved design writes them where it has them.

export const inboxCopy = {
  line: "New leads from the Engine showrooms. Leads from today's configurators are under Older leads.",
  title: "Inbox",
  empty: "No new leads yet.",
  noMatches: "No leads match these filters.",
  noneInMarket: "No new leads in this market yet.",
  allTypes: "All types",
  allStatuses: "All statuses",
  type: "Type",
  status: "Status",
  from: "From",
  to: "To",
  show: "Show",
  clear: "Clear",
  badDates: "Those dates can't be used, so every date is shown. Choose both, at most 400 days.",
  loading: "Loading leads…",
  failed: "Leads couldn't be loaded.",
  refused: "Your role can't read leads.",
  retry: "Try again",
  pastEnd: "There are no more leads on this page.",
  showing: (from: number, to: number, total: number) => `Showing ${from}–${to} of ${total}`,
  pages: "Pages of leads",
  previous: "Newer",
  next: "Older",
  kpi: {
    newToday: "New today",
    /** "9 test drives": each type counted, one and many. */
    ofType: {
      test_drive: ["test drive", "test drives"],
      quote: ["quote", "quotes"],
      contact: ["contact", "contacts"],
      whatsapp: ["WhatsApp", "WhatsApp"],
      reserve: ["reserve", "reserves"],
      interest: ["waitlist", "waitlist"],
    } satisfies Record<LeadType, [one: string, many: string]>,
    noneToday: "None yet today",
    awaiting: "Awaiting first contact",
    awaitingMeta: "Still marked New",
    testDrives: "Test drives, 7 days",
    noneBefore: "None in the 7 days before",
    vsBefore: (percent: number) => `${percent > 0 ? "+" : ""}${percent}% vs the 7 days before`,
  },
  export: {
    open: "Export CSV",
    ask: (n: number, leads: number) =>
      `The file will hold the full contact details of ${people(n)}, in ${leads} ${leads === 1 ? "lead" : "leads"}. The export is recorded in the audit trail.`,
    confirm: (n: number) => `Export ${people(n)}`,
    cancel: "Cancel",
    done: (n: number) => `Exported ${people(n)}. Delete the file when you're done with it.`,
    failed: "Nothing was exported.",
  },
} as const;

export const detailCopy = {
  back: "← Leads",
  request: "Request",
  model: "Model",
  preferred: "Preferred time",
  phone: "Phone",
  email: "Email",
  reference: "Reference",
  city: "City",
  consent: "Consent",
  consentValue: (version: string, when: string) => `${version} · recorded ${when}`,
  via: (source: string) => `via ${source}`,
  reveal: "Reveal",
  hide: "Hide",
  revealLabel: (field: string) => `Reveal ${field}: recorded in the audit trail`,
  hideLabel: (field: string) => `Hide ${field}`,
  notShown: "Not shown.",
  loading: "Loading the lead…",
  notFound: "There's no such lead.",
  brand: "Brand",
  events: {
    captured: (source: string | null) => (source ? `Lead created, from ${source}` : "Lead created"),
    status: (from: string, to: string) => `Status changed from ${from} to ${to}`,
    contact: "Contact attempted",
    score: "Score updated",
    noteWithheld: "A note was added. Your role can't read it.",
  },
  colleague: "a colleague",
  timeline: "Timeline",
  noTimeline: "Nothing has happened to this lead yet.",
  note: "Note",
  noteHint: "For staff only. Don't write phone numbers or emails here.",
  saveNote: "Save note",
  noteSaved: "Note saved.",
  noteEmpty: "Write the note first.",
  noteNotSaved: "Note not saved.",
  status: "Status",
  current: "now",
  changeTo: "Change to",
  saveStatus: "Save status",
  markContacted: "Mark contacted",
  statusSaved: (label: string) => `Marked ${label.toLowerCase()}.`,
  statusNotSaved: "Status not saved.",
} as const;

/** Why nothing was shown or saved. */
export const failureCopy = {
  pageOff: "This page is switched off.",
  notAllowed: "Only an owner or operations can do this.",
  guardFailed: "Your access couldn't be checked. Try again.",
  invalid: "That request isn't valid.",
  notReady: "This isn't switched on yet.",
  signInAgain: "Your sign-in has expired. Sign in again.",
  unconfirmed:
    "We couldn't confirm whether this happened. Reload the page to check before trying again.",
  unreadable:
    "The answer couldn't be read, so nothing is shown. It was recorded in the audit trail.",
} as const;

/** The export's columns, in order. */
export const exportColumns = [
  "Received",
  "Brand",
  "Market",
  "Type",
  "Status",
  "Name",
  "Phone",
  "Email",
  "City",
  "Model",
  "Trim",
  "Preferred time",
  "Reference",
  "Source",
  "Consent text",
  "Consent recorded",
] as const;

export const NOTE_MAX_LENGTH = 2000;
