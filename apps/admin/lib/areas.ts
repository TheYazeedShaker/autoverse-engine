import { AREA_LABELS, STAFF_AREAS, type StaffArea } from "./auth/roles";

// The fifteen areas as the shell shows them (A3b): where each lives, which step of the build order
// builds it (docs/merge-map/order.md), and whether it is about the whole company. The sidebar shows an
// area only when the database says the person may read it (lib/shell/nav.ts); this table never decides
// access.

export interface AreaEntry {
  area: StaffArea;
  label: string;
  path: string;
  /** The step of docs/merge-map/order.md that builds the area's pages. */
  arrivesIn: string;
  /**
   * About the whole company (D32): the page ignores the market switcher and says "All markets".
   * Staff, Access (roles and invites), the audit trail (Changes), System, and Finance's totals.
   */
  companyWide: boolean;
  /** Shown inside another page, so not in the menu. Who may see it is still its own area. */
  inside?: StaffArea;
}

const STEPS: Record<StaffArea, Omit<AreaEntry, "area" | "label">> = {
  overview: { path: "/", arrivesIn: "A6", companyWide: false },
  catalogue: { path: "/catalogue", arrivesIn: "A12", companyWide: false },
  brochures: { path: "/brochures", arrivesIn: "A26", companyWide: false },
  distribution: { path: "/distribution", arrivesIn: "A17", companyWide: false },
  protection: { path: "/protection", arrivesIn: "A19", companyWide: false, inside: "catalogue" },
  leads: { path: "/leads", arrivesIn: "A9", companyWide: false },
  analytics: { path: "/analytics", arrivesIn: "A19b", companyWide: false },
  clients: { path: "/clients", arrivesIn: "A16", companyWide: false },
  plans: { path: "/plans", arrivesIn: "A20", companyWide: false },
  prices: { path: "/prices", arrivesIn: "A20", companyWide: false },
  finance: { path: "/finance", arrivesIn: "A22", companyWide: true },
  changes: { path: "/changes", arrivesIn: "A7b", companyWide: true },
  system: { path: "/system", arrivesIn: "A7b", companyWide: true },
  staff: { path: "/staff", arrivesIn: "A7b", companyWide: true },
  access: { path: "/access", arrivesIn: "A7b", companyWide: true },
};

/** In the table's order (app_auth.staff_areas.sort), which is the sidebar's order. */
export const AREAS: readonly AreaEntry[] = STAFF_AREAS.map((area) => ({
  area,
  label: AREA_LABELS[area],
  ...STEPS[area],
}));

export function areaEntry(area: StaffArea): AreaEntry {
  const entry = AREAS.find((a) => a.area === area);
  if (!entry) throw new Error(`unknown area: ${area}`);
  return entry;
}
