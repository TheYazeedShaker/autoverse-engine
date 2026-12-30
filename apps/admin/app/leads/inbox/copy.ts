const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;
const leadsOf = (n: number) => `${n} ${n === 1 ? "lead" : "leads"}`;

// The words of one lead's page and of the export (A9), as the approved design writes them where it has them.

export const inboxCopy = {
  export: {
    open: "Export leads",
    /** How many people the older ones are is known only once they are exported: at most one each. */
    ask: (n: number, leads: number, older: number) =>
      [
        `The file will hold the full contact details of ${older > 0 && leads > 1 ? "up to " : ""}${people(n)}, in ${leadsOf(leads)}.`,
        older > 0
          ? `${older === leads ? (leads === 1 ? "It" : "All of them") : `${older} of them`} came from the older form, which kept no record of consent. The file says so beside each.`
          : null,
        "The export is recorded in the audit trail.",
      ]
        .filter(Boolean)
        .join(" "),
    confirm: (leads: number) => `Export ${leadsOf(leads)}`,
    cancel: "Cancel",
    done: (n: number) => `Exported ${people(n)}. Delete the file when you're done with it.`,
    failed: "Nothing was exported.",
    newMissing: (why: string) => `The new leads aren't in the file. ${why}`,
    noConsent: "Not recorded (older form)",
    noConsentAt: "No",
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
  noConsent: "Not recorded: the older form didn't ask",
  answers: "Their answers",
  answersWithheld: "They wrote something more. Your role can't read it.",
  consentValue: (version: string, when: string) => `${version} · recorded ${when}`,
  via: (source: string) => `via ${source}`,
  reveal: "Reveal",
  hide: "Hide",
  revealLabel: (field: string) => `Reveal ${field}: recorded in the audit trail`,
  hideLabel: (field: string) => `Hide ${field}`,
  notShown: "Not shown.",
  loading: "Loading the lead…",
  notFound: "There's no such lead.",
  missing: "New leads aren't shown here yet.",
  olderMissing: "Older requests can't be opened yet: the database is waiting for an update.",
  failed: "The lead couldn't be loaded.",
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
  olderOff: "Older requests can only be read right now.",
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
  "Colour",
  "Their answers",
] as const;

export const NOTE_MAX_LENGTH = 2000;
