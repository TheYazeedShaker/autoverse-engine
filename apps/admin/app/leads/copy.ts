// The Leads page's words (A9), in one place. Plain, short, one idea each.

export const leadsCopy = {
  tabs: { label: "Leads sections", inbox: "Inbox", older: "Older leads" },
  /** The inbox until the database has a masked read of the new leads (see inbox/types.ts). */
  inboxNotReady: {
    title: "New leads aren't shown here yet",
    sentence:
      "The database can't yet hand this page new leads with their phone and email hidden, so none are shown.",
    action: "See older leads",
  },
  older: {
    title: "Older leads",
    about:
      "From the older configurator form, which kept no record of consent. They are read-only and can't be exported.",
    marketHelp: "About older leads and markets",
    market: "Older leads carry no market, so the market chosen above doesn't filter them.",
    from: "From",
    to: "To",
    brand: "Brand ID",
    brandHelp: "One brand ID, as the Model column shows it",
    show: "Show",
    clear: "Clear",
    loading: "Loading older leads…",
    empty: "No older leads in these dates.",
    pastEnd: "There are no more older leads on this page.",
    failed: "Older leads couldn't be loaded.",
    refused: "Your role can't read older leads.",
    retry: "Try again",
    badDates: "Those dates can't be used, so the last 90 days are shown.",
    badRange: "Choose at most 400 days, with the first date before the last.",
    badBrand: "That isn't a brand ID, so every brand is shown.",
    prefers: (when: string) => `Prefers ${when}`,
    via: (site: string) => `via ${site}`,
    hasNotes: "Has notes in the older admin",
    showing: (from: number, to: number, total: number) => `Showing ${from}–${to} of ${total}`,
    pages: "Pages of older leads",
    previous: "Newer",
    next: "Older",
  },
  columns: {
    lead: "Lead",
    type: "Type",
    model: "Model",
    source: "Source",
    status: "Status",
    received: "Received",
    age: "Age",
  },
  none: "—",
} as const;
