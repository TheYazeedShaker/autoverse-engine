import { requestUsage } from "../../app/analytics/request";
import { healthOf } from "../../app/catalogue/groups";
import { loadCatalogue } from "../../app/catalogue/load";
import { brandsOf, inMarket } from "../../app/clients/brands";
import { requestClients } from "../../app/clients/request";
import { loadLeads } from "../../app/leads/load";
import { parseLeadsQuery } from "../../app/leads/query";
import type { StaffMember } from "../auth/decide";
import type { StaffArea } from "../auth/roles";
import { requestCars, type CarMap } from "../cars/car-map";
import { EVERYTHING, scopeOf } from "../cars/directory";
import { openAreas } from "../shell/open-areas";
import { dateIn } from "./figures";
import { mostUsed, type Facts, type MostUsedCar } from "./todo";

// The Overview's list, figures and most used cars, for the market in the top bar. They are what the
// Leads, Clients, Catalogue and Analytics pages say, from those pages' own loaders, so a number here and
// the page it links to can't disagree. Only areas the person can open are read.

export interface Home {
  market: string | null;
  carMap: CarMap["state"];
  open: ReadonlySet<StaffArea>;
  /** The areas that are open and couldn't be read. */
  failed: StaffArea[];
  facts: Facts;
  /** Everyone who used a configurator in the last 30 days; null: not known. */
  used: number | null;
  health: ReturnType<typeof healthOf>;
  top: MostUsedCar[];
}

export async function loadHome(staff: StaffMember): Promise<Home> {
  const [open, { map, market, linked }] = await Promise.all([openAreas(staff), requestCars(staff)]);
  const [leads, clients, catalogue, usage] = await Promise.all([
    open.has("leads") ? loadLeads(staff, parseLeadsQuery({})) : null,
    open.has("clients") ? requestClients() : null,
    open.has("catalogue") ? loadCatalogue(staff) : null,
    open.has("analytics") ? requestUsage() : null,
  ]);
  const cars = catalogue?.kind === "ok" ? catalogue.data.cars : null;
  const failed: StaffArea[] = [];
  const sources = leads?.kind === "ok" ? Object.values(leads.data.sources) : [];
  if (leads && (leads.kind !== "ok" || sources.includes("failed"))) failed.push("leads");
  if (clients && clients.kind !== "ok") failed.push("clients");
  if (catalogue && !cars) failed.push("catalogue");
  if (open.has("analytics") && !usage) failed.push("analytics");
  if (catalogue?.kind === "ok" && catalogue.data.failed.includes("health")) failed.push("system");
  const sides = map.state === "ok" ? map.sides : [];
  const scope = scopeOf(sides, { ...EVERYTHING, market: map.state === "ok" ? market : null });
  return {
    market,
    carMap: map.state,
    open,
    failed,
    facts: {
      today: dateIn("Africa/Cairo", new Date()),
      leads: leads?.kind === "ok" ? leads.data.figures : null,
      clients:
        clients?.kind === "ok"
          ? clients.data.filter(
              (c) => c.kind === "client" && inMarket(brandsOf(c.brand_ids, map, linked), market),
            )
          : null,
      cars,
    },
    used: usage && usage.reduce((n, r) => n + (scope.has(r.brand_id, r.model_id) ? r.used : 0), 0),
    health: cars && healthOf(cars.flatMap((c) => c.sides)),
    top: cars ? mostUsed(cars) : [],
  };
}
