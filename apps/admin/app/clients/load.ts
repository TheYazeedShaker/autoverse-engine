import type { StaffMember } from "../../lib/auth/decide";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { requestCars, type CarMap } from "../../lib/cars/car-map";
import type { Read } from "../../lib/commercial/read";
import { dateIn } from "../../lib/overview/figures";
import { mayRead } from "../../lib/overview/read";
import { openAreas } from "../../lib/shell/open-areas";
import { parseAnalyticsQuery } from "../analytics/query";
import { readTotals } from "../analytics/read";
import { configuratorOrigin } from "../catalogue/configurator";
import {
  brandsOf,
  inMarket,
  unlinkedBrands,
  usedBy,
  type ClientBrand,
  type UsageRow,
} from "./brands";
import { readClient, readClients, type ClientRow } from "./read";

// What the list of clients is made of. The clients are the page; use, users and the brands nobody is
// linked to are asked for only when the person may read them, and a gap is a gap, never 0.

/** Each client's users are in its own record, one read each: past this many clients they aren't read. */
const USERS_FOR = 12;

export interface ClientsData {
  today: string;
  market: string | null;
  cars: CarMap["state"];
  /** The clients the market leaves in, and how many it leaves out. */
  clients: {
    row: ClientRow;
    brands: ClientBrand[];
    users: number | null;
    used: number | null;
  }[];
  left: number;
  /** null: which market a brand is in, or who holds it, can't be told. */
  unlinked: ReturnType<typeof unlinkedBrands> | null;
  /** Today's admin, for someone who may change clients. */
  origin: string | null;
}

export async function loadClients(staff: StaffMember): Promise<Read<ClientsData>> {
  const [supabase, log] = [await serverClient(), await requestLogger()];
  const { from, to } = parseAnalyticsQuery({}, new Date());
  const [read, { map, market, linked }, usage, editor] = await Promise.all([
    readClients(supabase, log),
    requestCars(staff),
    openAreas(staff).then((open): Promise<UsageRow[] | null> | null =>
      open.has("analytics") ? readTotals(supabase, log, "clients_usage", from, to) : null,
    ),
    mayRead(supabase, staff, "clients", log, "catalogue", "w"),
  ]);
  if (read.kind !== "ok") return read;
  const all = read.data.map((row) => ({ row, brands: brandsOf(row.brand_ids, map, linked) }));
  const shown = all.filter((c) => inMarket(c.brands, market));
  const clients = await Promise.all(
    shown.map(async (c) => {
      const record =
        shown.length <= USERS_FOR ? await readClient(supabase, c.row.org_id, log) : null;
      return {
        ...c,
        users: record?.kind === "ok" ? record.data.seats.used : null,
        used: usedBy(c.row.brand_ids, map, market, usage),
      };
    }),
  );
  return {
    kind: "ok",
    data: {
      today: dateIn("Africa/Cairo", new Date()),
      market,
      cars: map.state,
      clients,
      left: all.length - shown.length,
      unlinked:
        map.state === "ok"
          ? unlinkedBrands(
              new Set(read.data.filter((r) => r.kind === "client").flatMap((r) => r.brand_ids)),
              map,
              { linked, market, usage },
            )
          : null,
      origin: editor === true ? configuratorOrigin() : null,
    },
  };
}
