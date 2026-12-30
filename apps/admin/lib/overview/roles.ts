import { PLATFORM_ROLES, type StaffArea } from "../auth/roles";
import { LISTS, type Todo } from "./todo";

// The new Overview (A6, admin_overview_v2): which parts and figures each role gets. A role only chooses.
// A part or a figure of an area the person can't open isn't there and is never asked for. Pure.

type Role = (typeof PLATFORM_ROLES)[number];
export type Part = "visits" | "products" | "movers" | "markets" | "clients" | "ahead" | "changes";
export type Figure =
  | "leads"
  | "clients"
  | "invoiced"
  | "costs"
  | "brochureVisits"
  | "mostUsed"
  | "alerts"
  | "checks"
  | "unfinished";

export interface RoleView {
  needs: readonly Todo[];
  figures: readonly Figure[];
  parts: readonly Part[];
}

// What doesn't work is the status line's, so it isn't a line of the list too.
const without = (role: Role, ...left: Todo[]) => LISTS[role].filter((t) => !left.includes(t));

const COMPANY: readonly Part[] = ["visits", "products", "movers", "markets", "clients", "ahead"];

export const VIEWS: Record<Role, RoleView> = {
  superadmin: {
    needs: [
      "waiting",
      "invoices",
      "tokens",
      "openTrial",
      "ending",
      "over",
      "unfinished",
      "unofficial",
      "brochures",
      "price",
      "pictures",
    ],
    figures: ["leads", "clients", "invoiced", "costs"],
    parts: COMPANY,
  },
  // Runs all of it but the money.
  ops: {
    needs: without("ops", "broken"),
    figures: ["leads", "clients", "checks", "unfinished"],
    parts: [...COMPANY, "changes"],
  },
  sales: {
    needs: ["waiting", "tokens", "openTrial", "ending", "over", "unused", "client", "unofficial"],
    figures: ["leads", "clients", "mostUsed"],
    parts: ["visits", "movers", "markets", "clients", "ahead"],
  },
  marketing: {
    needs: ["brochures", "noBrochure", "unofficial", "price", "arabic", "waiting"],
    figures: ["brochureVisits", "mostUsed", "leads"],
    parts: ["visits", "movers", "markets", "products"],
  },
  finance: {
    needs: LISTS.finance,
    figures: ["invoiced", "costs", "clients"],
    parts: ["clients", "ahead"],
  },
  tech: {
    needs: without("tech", "broken"),
    figures: ["checks", "alerts", "unfinished"],
    parts: ["products", "changes"],
  },
  // Works on the cars: what the products have, and what was changed on them.
  artist: { needs: LISTS.artist, figures: [], parts: ["products", "changes"] },
  // Reads the company as the owner does; the leads aren't theirs.
  advisor: {
    needs: LISTS.advisor,
    figures: ["clients", "invoiced", "costs", "mostUsed"],
    parts: COMPANY,
  },
  // The staff list and the changes are the only areas with something for this page.
  hr: { needs: [], figures: [], parts: ["changes"] },
  read_only: {
    needs: [],
    figures: ["clients", "mostUsed", "brochureVisits"],
    parts: ["visits", "products", "movers", "markets", "clients", "changes"],
  },
};

/** One of these has to be open for the part or the figure to be there. */
const NEEDS_AREA: Record<Part | Figure, readonly StaffArea[]> = {
  visits: ["analytics"],
  products: ["catalogue", "brochures", "analytics"],
  movers: ["analytics"],
  markets: ["analytics"],
  clients: ["clients"],
  ahead: ["clients", "finance"],
  changes: ["changes"],
  leads: ["leads"],
  invoiced: ["finance"],
  costs: ["finance"],
  brochureVisits: ["analytics"],
  mostUsed: ["analytics"],
  alerts: ["system"],
  checks: ["system"],
  unfinished: ["analytics"],
};

export const shownOf = <T extends Part | Figure>(
  keys: readonly T[],
  open: ReadonlySet<StaffArea>,
) => keys.filter((k) => NEEDS_AREA[k].some((area) => open.has(area)));
