import { headers } from "next/headers";
import { cache } from "react";
import type { StaffMember } from "../auth/decide";
import type { StaffArea } from "../auth/roles";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../flags";
import { TRACE_HEADER } from "../log";
import { shellAreas } from "./context";

// The areas a page may link to for this person: their role reads it, and its page is built and switched
// on. An area with no page of its own yet isn't linked. System is here for what other pages show of it.

const PAGES: Partial<Record<StaffArea, string>> = {
  catalogue: FLAGS.adminCars,
  analytics: FLAGS.adminAnalytics,
  leads: FLAGS.adminLeads,
  clients: FLAGS.adminClients,
  changes: FLAGS.adminChanges,
  distribution: FLAGS.adminDistribution,
  protection: FLAGS.adminProtection,
  brochures: FLAGS.adminBrochures,
  plans: FLAGS.adminPlans,
  prices: FLAGS.adminPlans,
  finance: FLAGS.adminFinance,
  staff: FLAGS.adminUsers,
};

export const openAreas = cache(async (staff: StaffMember): Promise<ReadonlySet<StaffArea>> => {
  const trace = (await headers()).get(TRACE_HEADER) ?? undefined;
  const { areas } = await shellAreas(staff);
  const open = await Promise.all(
    areas.map(async (area) => {
      if (area === "system") return true;
      const flag = PAGES[area];
      return flag
        ? await isFlagEnabled(flag, ADMIN_DISTINCT_ID, undefined, undefined, trace)
        : false;
    }),
  );
  return new Set(areas.filter((_, i) => open[i]));
});
