import { requestUsage } from "../../app/analytics/request";
import { healthOf } from "../../app/catalogue/groups";
import { loadCatalogue } from "../../app/catalogue/load";
import { brandsOf, inMarket } from "../../app/clients/brands";
import { requestClients } from "../../app/clients/request";
import { buildWhere } from "../../app/distribution/model";
import { readOpens } from "../../app/distribution/read";
import { loadLeads } from "../../app/leads/load";
import { parseLeadsQuery } from "../../app/leads/query";
import { buildPictures } from "../../app/protection/model";
import type { StaffMember } from "../auth/decide";
import type { StaffArea } from "../auth/roles";
import { requestLogger, serverClient } from "../auth/server";
import { requestCars, type CarMap } from "../cars/car-map";
import { EVERYTHING, scopeOf } from "../cars/directory";
import { readLive } from "../live/read";
import { readSides } from "../live/sides";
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

/** What the Protection and the Where it's shown pages list, each only when the person can open it. */
async function loadLive(open: Home["open"], market: string | null) {
  const [mine, where] = [open.has("protection"), open.has("distribution")];
  if (!mine && !where) return { pictures: null, newSites: null };
  const [supabase, log] = [await serverClient(), await requestLogger()];
  const [cars, protection, sites, opens] = await Promise.all([
    readSides(supabase, market, log),
    mine ? readLive("protection", log) : null,
    where ? readLive("sites", log) : null,
    where ? readOpens(supabase, log) : null,
  ]);
  const sides = cars.kind === "ok" ? cars.sides : null;
  return {
    pictures:
      sides && protection?.kind === "ok" && protection.data.known
        ? buildPictures(sides, protection.data)
        : null,
    newSites:
      sides && sites?.kind === "ok" && opens
        ? buildWhere(sides, opens, sites.data)
            .websites.filter((w) => w.state === "new")
            .map((w) => w.host)
        : null,
  };
}

export async function loadHome(staff: StaffMember): Promise<Home> {
  const [open, { map, market, linked }] = await Promise.all([openAreas(staff), requestCars(staff)]);
  const [leads, clients, catalogue, usage, live] = await Promise.all([
    open.has("leads") ? loadLeads(staff, parseLeadsQuery({})) : null,
    open.has("clients") ? requestClients() : null,
    open.has("catalogue") ? loadCatalogue(staff) : null,
    open.has("analytics") ? requestUsage() : null,
    loadLive(open, market),
  ]);
  const cars = catalogue?.kind === "ok" ? catalogue.data.cars : null;
  const failed: StaffArea[] = [];
  const sources = leads?.kind === "ok" ? Object.values(leads.data.sources) : [];
  if (leads && (leads.kind !== "ok" || sources.includes("failed"))) failed.push("leads");
  if (clients && clients.kind !== "ok") failed.push("clients");
  if (catalogue && !cars) failed.push("catalogue");
  if (open.has("analytics") && !usage) failed.push("analytics");
  if (catalogue?.kind === "ok" && catalogue.data.failed.includes("health")) failed.push("system");
  if (open.has("protection") && !live.pictures) failed.push("protection");
  if (open.has("distribution") && !live.newSites) failed.push("distribution");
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
      ...live,
    },
    used: usage && usage.reduce((n, r) => n + (scope.has(r.brand_id, r.model_id) ? r.used : 0), 0),
    health: cars && healthOf(cars.flatMap((c) => c.sides)),
    top: cars ? mostUsed(cars) : [],
  };
}
