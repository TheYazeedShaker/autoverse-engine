import type { StaffMember } from "../../lib/auth/decide";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { requestCars, type CarMap } from "../../lib/cars/car-map";
import type { Read } from "../../lib/commercial/read";
import { EVERYTHING, scopeOf, sharedUse, type LeftOut } from "../../lib/cars/directory";
import { dateIn } from "../../lib/overview/figures";
import { mayRead } from "../../lib/overview/read";
import { openAreas } from "../../lib/shell/open-areas";
import { requestUsage } from "../analytics/request";
import { configuratorOrigin } from "../catalogue/configurator";
import {
  brandsOf,
  inMarket,
  unlinkedBrands,
  usedBy,
  type ClientBrand,
  type UsageRow,
} from "./brands";
import { mayChangeClients } from "./edit-read";
import { overWords } from "./limits";
import { requestLimits } from "./limits-read";
import { readClient, type ClientRow } from "./read";
import { requestClients } from "./request";

// What the list of clients is made of. The clients are the page; use, users and the brands nobody is
// linked to are asked for only when the person may read them, and a gap is a gap, never 0.

/** Each client's users are in its own record, one read each: past this many clients they aren't read. */
const USERS_FOR = 12;
const SEATS = "studio.seats";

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
    /** How it is past its plan, in words; null when it isn't, or nobody can say. */
    over: string | null;
  }[];
  limitsFailed: boolean;
  left: number;
  /** The visits a chosen market's figures can't have. */
  shared: LeftOut | null;
  /** null: which market a brand is in, or who holds it, can't be told. */
  unlinked: ReturnType<typeof unlinkedBrands> | null;
  /** Today's admin, for someone who may change clients. */
  origin: string | null;
  /** Clients are changed here: the forms are on, and archived clients are their own list. */
  editing: boolean;
}

export async function loadClients(staff: StaffMember): Promise<Read<ClientsData>> {
  const [supabase, log] = [await serverClient(), await requestLogger()];
  const limitsRead = requestLimits();
  const list = Promise.all([requestClients(), requestCars(staff), limitsRead]).then(
    async ([read, { map, market, linked }, limits]) => {
      if (read.kind !== "ok") return read;
      const all = read.data.map((row) => ({ row, brands: brandsOf(row.brand_ids, map, linked) }));
      const shown = all.filter((c) => inMarket(c.brands, market));
      const users = await Promise.all(
        shown.map(async (c) => {
          // The plan limits already count a client's users (active and invited, as its record does), for
          // every client held to a number of them: its whole record is read only where they don't.
          const seats =
            limits.kind === "ok"
              ? limits.data.find((l) => l.org_id === c.row.org_id && l.feature_key === SEATS)
              : undefined;
          if (seats) return seats.used;
          if (shown.length > USERS_FOR) return null;
          const record = await readClient(supabase, c.row.org_id, log);
          return record.kind === "ok" ? record.data.seats.used : null;
        }),
      );
      const rows = shown.map((c, i) => ({ ...c, users: users[i] ?? null }));
      return { kind: "ok", rows, everyone: read.data, map, market, linked } as const;
    },
  );
  const [read, usage, editor, limits, editing] = await Promise.all([
    list,
    openAreas(staff).then((open): Promise<UsageRow[] | null> | null =>
      open.has("analytics") ? requestUsage() : null,
    ),
    mayRead(supabase, staff, "clients", log, "w"),
    limitsRead,
    mayChangeClients(staff),
  ]);
  if (read.kind !== "ok") return read;
  const { rows, everyone, map, market, linked } = read;
  const clients = rows.map((c) => ({
    ...c,
    used: usedBy(c.row.brand_ids, map, market, usage),
    over:
      (limits.kind === "ok" && overWords(limits.data.filter((l) => l.org_id === c.row.org_id))) ||
      null,
  }));
  return {
    kind: "ok",
    data: {
      today: dateIn("Africa/Cairo", new Date()),
      market,
      cars: map.state,
      clients,
      limitsFailed: limits.kind !== "ok" && limits.kind !== "missing",
      left: everyone.length - rows.length,
      shared:
        usage && map.state === "ok"
          ? sharedUse(usage, scopeOf(map.sides, { ...EVERYTHING, market }))
          : null,
      unlinked:
        map.state === "ok"
          ? unlinkedBrands(
              new Set(everyone.filter((r) => r.kind === "client").flatMap((r) => r.brand_ids)),
              map,
              { linked, market, usage },
            )
          : null,
      origin: editor === true ? configuratorOrigin() : null,
      editing,
    },
  };
}
