// The words of the Finance page's one total in US dollars, and of the profit by client.

const LISTS = "Each invoice and contract keeps its own currency in the lists.";

export const usdCopy = {
  own: (rate: string, month: string) =>
    `Totals are in US dollars. Pounds are counted at ${rate} to the dollar, the rate typed for ${month}. ${LISTS}`,
  earlier: (rate: string, of: string, month: string) =>
    `Totals are in US dollars. Pounds are counted at ${rate} to the dollar, the rate of ${of}, because none is typed for ${month} yet. ${LISTS}`,
  none: (month: string) =>
    `Totals are in US dollars. No exchange rate is typed for ${month} or before it, so pounds are shown beside the dollars and not added to them.`,
  failed:
    "The exchange rates couldn't be loaded, so pounds are shown beside the dollars and not added to them.",
  /** Behind a large figure's help: what it was before it was one amount. */
  from: (amounts: string) => `In dollars and pounds: ${amounts}.`,
  usesEarlier: (months: string) =>
    `Pounds in ${months} are counted at the newest rate before then, because none is typed for that month.`,
  noRate: (months: string) =>
    `Pounds in ${months} are shown beside the dollars, because no rate is typed for then or before.`,
  revenueHelp:
    "What was on the invoices sent in each month. Drafts and voided invoices don't count. Pounds are counted at the rate of their own month.",
  yearTotal: "Last 12 months",
  monthAndTotal: "Month, total",
  dialogNote:
    "The totals in dollars use it from now on, here and in the current admin: for that month, and for later months until one has its own.",
} as const;

export const profitCopy = {
  title: "Profit by client",
  note: "Last 12 months, before tax",
  help: "Invoiced: what was on the invoices sent, before tax, paid or not. Drafts and voided invoices don't count, and a yearly invoice counts whole in the month it was issued. Its own costs: what its N-Gen work cost us, and what was typed as a cost for it.",
  failed: "The profit can't be worked out: part of it couldn't be loaded.",
  none: "Nothing was invoiced and no client has a cost of its own in the last 12 months.",
  columns: {
    client: "Client",
    invoiced: "Invoiced",
    costs: "Its own costs",
    profit: "Profit",
  },
  noCosts: "None recorded",
  upTo: (amount: string) => `Up to ${amount}`,
  noRate: "No rate",
  margin: (percent: string) => `${percent} of invoiced`,
  company: "The whole company",
  allClients: "Profit from all clients",
  shared: "Shared costs",
  sharedNote: "not split between the clients",
  ours: "Our own N-Gen use",
  left: "Left for the company",
  sharedParts: "What is in the shared costs",
  notes: {
    shared:
      "A client's profit has only its own costs taken off. Costs for everybody, such as hosting, are taken off the company's.",
    costsFrom: (month: string) =>
      `Costs are recorded from ${month}. Invoices before that have no costs against them, so the profit looks higher than it was.`,
    noCosts: "No cost is recorded in the last 12 months, so this is what was invoiced, not profit.",
    noSalaries: "No salaries are recorded, so they aren't taken off.",
    oldInvoices: (shown: string) =>
      `Only the newest ${shown} invoices are counted: older ones in the last 12 months are missing.`,
  },
} as const;
