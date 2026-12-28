/** The Overview's words (A6). */
export const overviewCopy = {
  figures: "Today's figures",
  loading: "Loading today's figures…",
  loadedAt: (when: string) => `${when}, Cairo time`,
  refresh: "Refresh",
  everyMarket: "These figures cover every market. They can't be split by market yet.",
  someFailed: "Some figures couldn't be loaded. Refresh to try again.",
  noneForRole: "Your role has no figures on this page.",
  missing: "—",
  failed: "Couldn't be loaded",
  notYet: "No figures yet today",
  average: (n: string) => `7-day average ${n}`,
  opened: {
    label: "Opened today",
    help: "Times a configurator was opened. Days are UTC. Updated about once an hour.",
    brands: (n: number) => `${n} ${n === 1 ? "brand" : "brands"}`,
  },
  used: {
    label: "Used today",
    help: "Visits that did something: turned the car, changed a colour or trim, or looked inside. Days are UTC.",
    models: (n: number) => `${n} ${n === 1 ? "model" : "models"}`,
    seen: (n: string) => `${n} seen`,
  },
  leads: {
    label: "Leads today",
    help: "Test drive and price requests sent from the configurators. Days are Cairo time.",
  },
  sessions: {
    label: "Sessions today",
    help: "Visits to a configurator. Days are UTC. Updated about once an hour.",
    average: (time: string) => `avg ${time}`,
    phones: (percent: string) => `${percent} on phones`,
  },
} as const;
