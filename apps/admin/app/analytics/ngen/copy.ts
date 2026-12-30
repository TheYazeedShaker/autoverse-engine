import { plural } from "../../../lib/commercial/words";

/** The words of N-Gen's figures: the Analytics page's third tab, and the same on a client's page. */
export const ngenCopy = {
  tab: "N-Gen",
  loading: "Loading N-Gen's figures…",
  failed: "N-Gen's figures couldn't be loaded. Refresh to try again.",
  missing: "N-Gen's figures aren't available here yet: the database doesn't have their read.",
  days: "Days are Cairo time. The test site is never counted.",
  period: "Period",
  periods: { 7: "Last 7 days", 30: "Last 30 days", 90: "Last 90 days" },
  client: "Client",
  allClients: "All clients",
  ours: (name: string) => `${name} (our own work)`,
  show: "Show",
  oursApart: "Our own work isn't in these figures.",
  seeOurs: "See our own work",
  onlyOurs: "This is our own work, not a client's.",
  noSuchClient: "That client isn't in N-Gen, so this is every client.",
  unnamed: "Clients and people aren't named: your role can't read clients.",
  market: {
    chosen: (market: string) =>
      `Only ${market}: by the car's market, or the client's when the car isn't known. A client's tokens are for all its markets.`,
    unknown: (pictures: number) =>
      `${plural(pictures, "picture has", "pictures have")} no known market and ${pictures === 1 ? "is" : "are"} always counted.`,
    apart: (pictures: number, failed: number) =>
      `Not in these totals: ${[
        plural(pictures, "picture"),
        ...(failed > 0 ? [`${failed} that didn't finish`] : []),
      ].join(
        " and ",
      )}, of cars or clients in several markets. N-Gen doesn't say which market a picture was for.`,
    not: {
      hidden:
        "These figures cover every market: where each car is sold isn't shown to your role yet.",
      failed:
        "These figures cover every market: where each car is sold couldn't be read. Refresh to try again.",
    },
  },
  figures: "N-Gen in the period",
  kpi: {
    tokens: "Tokens used",
    tokensNote: (users: number, all: number) => `by ${users} of ${plural(all, "client")}`,
    pictures: "Pictures made",
    picturesNote: "New pictures and edits",
    people: "People",
    peopleNote: "Made at least one",
    failed: "Didn't finish",
    failedNote: (share: string, asked: string) => `${share} of ${asked} requests`,
    failedHelp: "A request that doesn't finish gives its tokens back.",
    cost: "AI cost",
    costNote: (each: string) => `${each} a picture`,
    costHelp:
      "What the AI services charge us, from the use they report. Hosting isn't in it. Only owner and finance see it.",
    noPaid: "No paid pictures",
    value: "Token value",
    valueNote: (each: string) => `at ${each} a token`,
    valueHelp:
      "The tokens used, at the cheapest top-up price, so the margin never looks better than it is.",
    margin: "Margin",
    over: (amount: string) => `${amount} over cost`,
    under: (amount: string) => `${amount} under cost`,
    noPrice: "No token price is set",
  },
  clients: {
    title: "Tokens by client",
    help: "Used and left are for the client's own token period. How long they last goes by the last 7 days. Pictures and money are for the period above.",
    empty: "No client here uses N-Gen.",
    client: "Client",
    tokens: "Tokens",
    lasts: "Will last until",
    pictures: "Pictures",
    of: (used: string, has: string) => `${used} of ${has} used`,
    left: (n: string) => `${n} left`,
    renews: (day: string) => `renews ${day}`,
    wholeTrial: "for the whole trial",
    noRenewal: "doesn't renew",
    marketUnknown: "Market not known",
    worth: (value: string, margin: number) => `tokens worth ${value}, margin ${margin}%`,
    noTokens: "no token value",
  },
  status: {
    ours: "Our own work, no tokens",
    trialUntil: (day: string) => `Trial until ${day}`,
    trialOpen: "Trial, no end date",
    active: "Active",
    past_due: "Payment late",
    paused: "Paused",
    none: "No active plan",
  },
  lasts: {
    empty: "No tokens left",
    unused: "Not used this week",
    renews: "Enough until they renew",
    about: (day: string) => `About ${day}`,
    pace: (n: string) => `${n} a day this week`,
    none: "—",
  },
  steps: {
    title: "Where the AI cost goes",
    make: "Making the picture",
    plan: "Planning the scene",
    check: "Checking the result",
  },
  daily: {
    title: "Pictures a day",
    label: (from: string, to: string, most: string) =>
      `Pictures a day, ${from} to ${to}. The most was ${most}.`,
    busiest: (day: string, n: string) => `Busiest: ${day}, ${n}`,
    day: "Day",
    table: "Show as a table",
  },
  by: {
    person: "By person",
    car: "By car",
    size: "By size",
    tool: "By tool",
    more: (n: number, pictures: string) => `${n} more, ${pictures} pictures`,
  },
  noPictures: "No pictures in this period.",
  notRecorded: "Not recorded",
  someone: "Someone",
  former: "A former client",
  why: {
    title: "Why it didn't finish",
    help: "The reason is kept since 28 December 2026. Older ones say “Not recorded”.",
  },
  problems: {
    title: "What didn't finish",
    allDone: "Everything finished in this period.",
    capped: "Only the newest 500 over every client are listed and counted.",
    tool: "Tool",
    who: "Who",
    why: "Why",
    when: "When",
  },
  /** On a client's own page. */
  one: {
    title: "N-Gen, last 30 days",
    lasts: "Tokens will last until",
    all: "See all of it in Analytics",
  },
} as const;

/** N-Gen's codes for why a request didn't finish, as today's admin says them. */
export const REASONS: Record<string, string> = {
  quota: "The AI service was busy",
  safety: "Turned down for safety",
  timeout: "It took too long",
  "upload-timeout": "The pictures took too long to send",
  "no-credit": "The AI service was unavailable",
  invalid: "The pictures or words couldn't be used",
  tokens: "Not enough tokens",
  other: "Something went wrong",
};
