import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AUTH_TIMEOUT_MS } from "../../lib/auth/config";
import type { StaffMember } from "../../lib/auth/decide";
import type { StaffArea } from "../../lib/auth/roles";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { listPictures } from "../../lib/car-pictures/store";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../lib/flags";
import { readOpenList } from "../../lib/brochures/open-list";
import { readBrochures } from "../../lib/brochures/read";
import type { Logger } from "../../lib/log";
import { dateIn } from "../../lib/overview/figures";
import { mayRead, rowsOf } from "../../lib/overview/read";
import { chosenMarket, shellAreas } from "../../lib/shell/context";
import { openAreas } from "../../lib/shell/open-areas";
import { requestUsage } from "../analytics/request";
import { requestClients } from "../clients/request";
import { readLive } from "../../lib/live/read";
import { marketsOf } from "../../lib/cars/directory";
import { sideKey } from "../../lib/live/sides";
import { brochuresOf, type Brochure } from "./brochures";
import { configuratorOrigin, currentAdmin } from "./configurator";
import type { CatalogueCar } from "./groups";
import { asListed, buildCatalogue, inItsMarkets, type ClientOf, type Health } from "./model";
import type { Pictures } from "./pictures";
import {
  readCar,
  readCars,
  readLinks,
  readSides,
  type CarAnswer,
  type CarSides,
  type ListedCar,
  type Read,
  type ReadFailure,
} from "./read";

// Everything a Catalogue page reads, together. The cars and their links are the page. The rest (use,
// health, clients) is asked for only when the person may open that area and its own page is switched on;
// without it the page has a gap, and when a read fails, one line says which.

// Whether the pictures are protected is asked of today's server, not of the database, so it is handed on
// as a promise: the page is sent without waiting for it.

export type Extra = "usage" | "health" | "clients" | "sides" | "brochures";

export interface Catalogue {
  cars: CatalogueCar[];
  /** The market in the top bar; null for all of them. */
  market: string | null;
  /** The markets couldn't be read, so these are every market's cars. */
  unfiltered: boolean;
  open: ReadonlySet<StaffArea>;
  /** May change cars, or clients: in the current admin, for now. */
  editor: boolean;
  linker: boolean;
  origin: string | null;
  /** One car's market sides with their settings, of the markets shown; null when they can't be read. */
  sides: CarSides["sides"] | null;
  /** One car's brochures, of the markets shown; null when nobody can say. */
  brochures: Brochure[] | null;
  /** null when this person isn't shown protection. It never rejects. */
  pictures: Promise<Pictures> | null;
  failed: Extra[];
}

const count = z.number().int().nonnegative();
const Checks = z.array(
  z.object({ brand_id: z.string(), model_id: z.string(), checks: count, ok: count }),
);
const Failing = z.array(z.object({ brand_id: z.string(), model_id: z.string() }));
const HEALTH_DAYS = 7;

async function readHealth(supabase: SupabaseClient, log: Logger): Promise<Health | null> {
  const now = new Date();
  const [checks, failing] = await Promise.all([
    rowsOf<z.output<typeof Checks>>(
      "uptime",
      Checks,
      log,
      async () =>
        await supabase
          .rpc("admin_ops_uptime", {
            p_from: dateIn("Africa/Cairo", now, 1 - HEALTH_DAYS),
            p_to: dateIn("Africa/Cairo", now),
          })
          .retry(false)
          .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
      undefined,
      "catalogue",
    ),
    rowsOf<z.output<typeof Failing>>(
      "failing",
      Failing,
      log,
      async () =>
        await supabase
          .rpc("admin_ops_failing_streaks", { p_min_fails: 1 })
          .retry(false)
          .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
      undefined,
      "catalogue",
    ),
  ]);
  return checks && failing && { checks, failing };
}

async function readPictures(
  supabase: SupabaseClient,
  staff: StaffMember,
  log: Logger,
): Promise<Pictures> {
  try {
    const [live, editor] = await Promise.all([
      readLive("protection", log),
      mayRead(supabase, staff, "protection", log, "catalogue", "w"),
    ]);
    if (live.kind !== "ok") return live;
    if (!live.data.known) return { kind: "not_known" };
    const origin = configuratorOrigin();
    return {
      kind: "ok",
      sides: Object.fromEntries(
        live.data.cars.map(({ brand, model, ...rest }) => [sideKey(brand, model), rest]),
      ),
      keyDates: live.data.keyDates,
      change: editor === true && origin ? currentAdmin.protection(origin) : null,
    };
  } catch {
    return { kind: "failed" };
  }
}

/** The clients and their brands. Our own organisations aren't anybody's client. */
async function readClientsOf(): Promise<ClientOf[] | null> {
  const read = await requestClients();
  if (read.kind !== "ok") return null;
  return read.data
    .filter((c) => c.kind === "client")
    .map((c) => ({ id: c.org_id, name: c.name, brandKeys: c.brand_ids }));
}

async function load(
  staff: StaffMember,
  id: string | null,
  readTheCars: (supabase: SupabaseClient, log: Logger) => Promise<Read<ListedCar[]>>,
): Promise<Read<Catalogue>> {
  const [supabase, log] = [await serverClient(), await requestLogger()];
  const extras = openAreas(staff).then(async (open) => {
    const pictures = open.has("protection") ? readPictures(supabase, staff, log) : null;
    const when = <T>(area: StaffArea, read: () => Promise<T>) => (open.has(area) ? read() : null);
    const [usage, health, clients, brochures] = await Promise.all([
      when("analytics", requestUsage),
      when("system", () => readHealth(supabase, log)),
      when("clients", readClientsOf),
      id && (await shellAreas(staff)).areas.includes("brochures")
        ? Promise.all([readBrochures(supabase, log, id), readOpenList(log)])
        : null,
    ]);
    return { open, usage, health, clients, brochures, pictures };
  });
  const [cars, links, sides, market, more, editor, linker, smallPictures] = await Promise.all([
    readTheCars(supabase, log),
    readLinks(supabase, id, log),
    readSides(supabase, id, log),
    chosenMarket(staff.userId),
    extras,
    mayRead(supabase, staff, "catalogue", log, "catalogue", "w"),
    mayRead(supabase, staff, "clients", log, "catalogue", "w"),
    isFlagEnabled(FLAGS.adminCarPictures, ADMIN_DISTINCT_ID).then((on) =>
      on ? listPictures(supabase, log) : null,
    ),
  ]);
  if (cars.kind !== "ok") return cars;
  const { open, usage, health, clients, brochures, pictures } = more;
  const origin = configuratorOrigin();
  const known = links.kind === "ok" ? links.data : null;
  const failed: Extra[] = [];
  if (open.has("analytics") && !usage) failed.push("usage");
  if (open.has("system") && !health) failed.push("health");
  if (open.has("clients") && !clients) failed.push("clients");
  // A database without the read yet is a page without what it shows, not a failure.
  if (sides.kind !== "ok" && sides.kind !== "missing") failed.push("sides");
  const [rows, siteList] = brochures ?? [];
  if (rows === null) failed.push("brochures");
  const told = sides.kind === "ok" ? sides.data : null;
  return {
    kind: "ok",
    data: {
      cars: buildCatalogue({
        cars: cars.data,
        links: known,
        sides: told,
        market,
        origin,
        usage,
        health,
        clients,
        pictures: smallPictures,
      }),
      market,
      unfiltered: known === null,
      open,
      editor: editor === true && origin !== null,
      linker: linker === true && origin !== null,
      origin,
      sides:
        (id && told?.[0]?.sides.filter((s) => market === null || marketsOf(s).includes(market))) ||
        null,
      brochures:
        rows && rows !== "missing"
          ? brochuresOf(cars.data[0], rows, siteList ?? null, known ?? [], market)
          : null,
      pictures,
      failed,
    },
  };
}

export const loadCatalogue = (staff: StaffMember): Promise<Read<Catalogue>> =>
  load(staff, null, async (supabase, log) => {
    const read = await readCars(supabase, log);
    return read.kind === "ok" ? { kind: "ok", data: read.data.cars } : read;
  });

/** One car, whole, and as the list has it. It is found whichever market is chosen. */
export async function loadCar(
  staff: StaffMember,
  id: string,
): Promise<{ kind: "ok"; data: { record: CarAnswer; catalogue: Catalogue } } | ReadFailure> {
  let record: CarAnswer | undefined;
  const read = await load(staff, id, async (supabase, log) => {
    const car = await readCar(supabase, id, log);
    if (car.kind !== "ok") return car;
    record = car.data;
    return { kind: "ok", data: [asListed(car.data)] };
  });
  if (read.kind !== "ok") return read;
  if (!record) return { kind: "failed" };
  return {
    kind: "ok",
    data: {
      record: inItsMarkets(record, read.data.cars[0], read.data.market),
      catalogue: read.data,
    },
  };
}
