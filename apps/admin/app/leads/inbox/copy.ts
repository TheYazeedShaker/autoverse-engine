import type { LeadType } from "@autoverse/types";

// The new leads' words (A9), as the approved design writes them where it has them.

export const inboxCopy = {
  line: "Test drives, quotes and waitlist requests from every brand's pages.",
  title: "Inbox",
  empty: "No leads match these filters.",
  allTypes: "All types",
  allStatuses: "All statuses",
  type: "Type",
  status: "Status",
  show: "Show",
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
    testDrives: "Test drives this week",
    noLastWeek: "None last week",
    vsLastWeek: (percent: number) => `${percent > 0 ? "+" : ""}${percent}% vs last week`,
  },
  export: {
    open: "Export CSV",
    ask: (people: number) =>
      `The file will hold the full contact details of ${people} ${people === 1 ? "person" : "people"}. The export is recorded in the audit trail.`,
    confirm: (people: number) => `Export ${people} ${people === 1 ? "person" : "people"}`,
    cancel: "Cancel",
    done: (people: number) =>
      `Exported ${people} ${people === 1 ? "person" : "people"}. Delete the file when you're done with it.`,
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
  /** The call never answered: it may have reached the database. */
  noAnswer: "The admin didn't answer. Reload the page to check before trying again.",
} as const;

export const NOTE_MAX_LENGTH = 2000;
