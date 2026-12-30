import { ngenIsOpen } from "../../app/analytics/ngen/request";
import { ngenView } from "../../app/analytics/ngen/load";
import { requestUsage } from "../../app/analytics/request";
import { loadBrochures } from "../../app/brochures/load";
import { healthOf } from "../../app/catalogue/groups";
import { loadCatalogue } from "../../app/catalogue/load";
import { withPictures } from "../../app/catalogue/pictures";
import { brandsOf, inMarket } from "../../app/clients/brands";
import { requestLimits } from "../../app/clients/limits-read";
import { requestClients } from "../../app/clients/request";
import { buildWhere } from "../../app/distribution/model";
import { readOpens } from "../../app/distribution/read";
import { readInvoices } from "../../app/finance/read";
import { loadLeads } from "../../app/leads/load";
import { parseLeadsQuery } from "../../app/leads/query";
import type { StaffMember } from "../auth/decide";
import type { StaffArea } from "../auth/roles";
import { requestLogger, serverClient } from "../auth/server";
import { requestCars, type CarMap } from "../cars/car-map";
import { EVERYTHING, scopeOf, sharedUse, type LeftOut } from "../cars/directory";
import { readLive } from "../live/read";
import { readSides } from "../live/sides";
import { chosenMarket } from "../shell/context";
import { openAreas } from "../shell/open-areas";
import { dateIn } from "./figures";
import { AREA_OF, LISTS, mostUsed, type Facts, type MostUsedCar } from "./todo";

// The Overview's list, figures and most used cars, for the market in the top bar. They are what the
// Leads, Clients, Catalogue, Brochures, Finance and Analytics pages say, from those pages' own loaders, so a number here and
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
  /** The visits a chosen market's number can't have. */
  shared: LeftOut | null;
  health: ReturnType<typeof healthOf>;
  top: MostUsedCar[];
}

/** The websites on no list that show our cars, as Where it's shown lists them. */
async function loadNewSites(market: string | null): Promise<string[] | null> {
  const [supabase, log] = [await serverClient(), await requestLogger()];
  const [cars, sites, opens] = await Promise.all([
    readSides(supabase, market, log),
    readLive("sites", log),
    readOpens(supabase, log),
  ]);
  if (cars.kind !== "ok" || sites.kind !== "ok" || !opens) return null;
  return buildWhere(cars.sides, opens, sites.data)
    .websites.filter((w) => w.state === "new")
    .map((w) => w.host);
}

const loadInvoices = async () => readInvoices(await serverClient(), await requestLogger());

export async function loadHome(staff: StaffMember): Promise<Home> {
  const [open, market, ngenOpen] = await Promise.all([
    openAreas(staff),
    chosenMarket(staff.userId),
    ngenIsOpen(staff),
  ]);
  // These lines have a read of their own: made only for a role whose list has the line.
  const reads = (line: "brochures" | "invoices" | "over") =>
    open.has(AREA_OF[line]) && LISTS[staff.role].includes(line);
  const [
    { map, linked },
    leads,
    clients,
    catalogue,
    usage,
    brochures,
    invoices,
    newSites,
    ngen,
    limits,
  ] = await Promise.all([
    requestCars(staff),
    open.has("leads") ? loadLeads(staff, parseLeadsQuery({})) : null,
    open.has("clients") ? requestClients() : null,
    open.has("catalogue") ? loadCatalogue(staff) : null,
    open.has("analytics") ? requestUsage() : null,
    reads("brochures") ? loadBrochures(staff, { figures: false }) : null,
    reads("invoices") ? loadInvoices() : null,
    open.has("distribution") ? loadNewSites(market) : null,
    ngenOpen ? ngenView(staff, 7, null) : null,
    reads("over") ? requestLimits() : null,
  ]);
  const pictures = catalogue?.kind === "ok" ? await catalogue.data.pictures : null;
  const cars = catalogue?.kind === "ok" ? withPictures(catalogue.data.cars, pictures) : null;
  const failed: StaffArea[] = [];
  const sources = leads?.kind === "ok" ? Object.values(leads.data.sources) : [];
  if (leads && (leads.kind !== "ok" || sources.includes("failed"))) failed.push("leads");
  if (
    (clients && clients.kind !== "ok") ||
    (limits && limits.kind !== "ok" && limits.kind !== "missing")
  )
    failed.push("clients");
  if (catalogue && !cars) failed.push("catalogue");
  // Of this area the list has only N-Gen's lines. The usage's own figure says when it couldn't be read.
  if (ngenOpen && !ngen) failed.push("analytics");
  if (catalogue?.kind === "ok" && catalogue.data.failed.includes("health")) failed.push("system");
  const lines = typeof brochures === "object" ? (brochures?.lines ?? null) : null;
  if (brochures && !lines) failed.push("brochures");
  if (invoices && invoices.kind !== "ok") failed.push("finance");
  if (pictures && pictures.kind !== "ok") failed.push("protection");
  if (open.has("distribution") && !newSites) failed.push("distribution");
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
      limits: limits?.kind === "ok" ? limits.data : null,
      cars,
      brochures: lines,
      invoices: invoices?.kind === "ok" ? invoices.data.rows : null,
      newSites,
      ngen: ngen === "missing" ? null : ngen,
    },
    used: usage && usage.reduce((n, r) => n + (scope.has(r.brand_id, r.model_id) ? r.used : 0), 0),
    shared: usage && sharedUse(usage, scope),
    health: cars && healthOf(cars.flatMap((c) => c.sides)),
    top: cars ? mostUsed(cars) : [],
  };
}
