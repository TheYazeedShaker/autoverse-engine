/** The words of the Analytics page's second tab: visits to the brochures and the showroom. */
export const webCopy = {
  tabs: {
    label: "Analytics parts",
    configurators: "Configurators",
    visits: "Brochures and showroom",
  },
  cairo: (readAt: string) => `Days are Cairo time. Read at ${readAt}, at most every 10 minutes.`,
  ourVisits: "Nmesis's own visits are counted too: they can't be told apart from clients' yet.",
  notConnected:
    "Page visits aren't connected yet. They will show here once the PostHog key is added to the admin's settings.",
  failed: "Page visits couldn't be loaded. Try again in a few minutes.",
  loading: "Loading page visits…",
  notRecorded: "Not recorded: these pages have been counted since 9 December 2026.",
  partly: "Counted since 9 December 2026 only, so this period is not complete.",
  nothing: "Nobody visited these pages in this period.",
  figures: "Page visits for the period",
  kpis: {
    brochureVisits: "Brochure visits",
    brochureVisitors: "Brochure visitors",
    showroomVisits: "Showroom visits",
    showroomVisitors: "Showroom visitors",
  },
  help: {
    visits:
      "One person's time on the pages, however many they open. Half an hour away starts a new visit.",
    visitors: "Different browsers. The same person on a phone and a laptop counts twice.",
  },
  tables: { brochure: "Brochures", showroom: "Showroom site" },
  page: "Page",
  visits: "Visits",
  visitors: "Visitors",
  configurator: "Configurator opened",
  gallery: "Gallery used",
  buttons: "Button clicked",
  trend: "Trend",
  all: "All together",
  everyCar: "every car and market",
  wholeVisits:
    "These four cover every car and market: one visit can open several cars' pages, so it can't be given to one.",
  noPages: "No page of what you chose was visited in this period.",
  otherPages: (n: number) =>
    n === 1
      ? "1 page isn't about one car in the Catalogue, so it is only under every car and All markets."
      : `${n} pages aren't about one car in the Catalogue, so they are only under every car and All markets.`,
  tableHelp:
    "The number of visits in which it happened. A visit to several pages counts once in “All together”.",
  brandPage: "Brand page",
  showroomBrochure: "Showroom brochure",
  home: "Showroom",
  compare: "Compare",
  configuratorPage: "Configurator",
  sections: {
    title: "Sections people reach",
    help: "The share of visits in which at least half the section was on screen.",
    none: "No section was reached in this period.",
  },
  clicks: {
    title: "Buttons clicked",
    button: "Button",
    leads: "Leads to",
    clicks: "Clicks",
    none: "No button was clicked in this period.",
  },
  devices: "Devices",
  countries: "Countries",
  noAudience: "The visits don't say.",
  other: "Not known",
  samePage: "Stays on the page",
  unknown: "Another address",
  phone: "A phone call",
  email: "An email",
  whatsapp: "WhatsApp",
  unnamed: "No label",
} as const;
