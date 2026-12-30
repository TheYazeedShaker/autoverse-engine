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

/**
 * A page in the menu that isn't an area of its own: the Links page. Whoever reads `needs` may open it, which
 * for the Overview is every role. It is about the whole company.
 */
export const MENU_PAGES = [
  { id: "links", label: "Links", path: "/links", needs: "overview", after: "overview" },
] as const satisfies readonly {
  id: string;
  label: string;
  path: string;
  needs: StaffArea;
  after: StaffArea;
}[];
export type MenuPage = (typeof MENU_PAGES)[number]["id"];

/** A page about the person themself: in the shell, and in no menu. The account button opens it. */
export const OWN_PAGES = [{ id: "profile", label: "Your profile", path: "/profile" }] as const;
export type OwnPage = (typeof OWN_PAGES)[number]["id"];

/** In the table's order (app_auth.staff_areas.sort), which is the sidebar's order. */
export const AREAS: readonly AreaEntry[] = STAFF_AREAS.map((area) => ({
  area,
  label: AREA_LABELS[area],
  ...STEPS[area],
}));

/** A page as the shell shows it: an area's, one of the menu's own, or the person's. */
export interface ShellEntry {
  id: StaffArea | MenuPage | OwnPage;
  label: string;
  path: string;
  companyWide: boolean;
}
const SHELL_ENTRIES: readonly ShellEntry[] = [
  ...AREAS.map(({ area, label, path, companyWide }) => ({ id: area, label, path, companyWide })),
  ...[...MENU_PAGES, ...OWN_PAGES].map(({ id, label, path }) => ({
    id,
    label,
    path,
    companyWide: true,
  })),
];
export const entryAt = (path: string) => SHELL_ENTRIES.find((e) => e.path === path);
export const labelOf = (id: ShellEntry["id"]) =>
  SHELL_ENTRIES.find((e) => e.id === id)?.label ?? id;

export function areaEntry(area: StaffArea): AreaEntry {
  const entry = AREAS.find((a) => a.area === area);
  if (!entry) throw new Error(`unknown area: ${area}`);
  return entry;
}

/** The menu for one person: their areas in order, each with the pages that follow it. */
export const menuEntries = (
  areas: readonly StaffArea[],
  pages: readonly MenuPage[],
): { id: StaffArea | MenuPage; label: string; path: string }[] =>
  AREAS.filter((a) => !a.inside && areas.includes(a.area)).flatMap((a) => [
    { id: a.area, label: a.label, path: a.path },
    ...MENU_PAGES.filter(
      (p) => p.after === a.area && pages.includes(p.id) && areas.includes(p.needs),
    ),
  ]);
