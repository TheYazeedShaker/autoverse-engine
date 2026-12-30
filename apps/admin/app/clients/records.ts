import type { StaffMember } from "../../lib/auth/decide";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { requestCars } from "../../lib/cars/car-map";
import type { Read } from "../../lib/commercial/read";
import { brandsOf, inMarket } from "./brands";
import { readClient, type ClientRecord, type ClientRow } from "./read";
import { requestClients } from "./request";

// Every client's own record, for the pages that ask one thing of all of them (who has an exception, whose
// bill a price is on). The database gives a record one client at a time, so they are read a few together,
// and past a limit the page says how many it didn't ask.

export const MAX_RECORDS = 60;
const TOGETHER = 10;

export interface ClientRecords {
  records: { row: ClientRow; record: ClientRecord }[];
  /** Clients whose record couldn't be read, or that are past the limit. */
  unread: number;
  /** Clients the chosen market leaves out. */
  elsewhere: number;
}

/** The clients the top bar's market leaves in; one whose market nobody knows is never left out. */
export async function clientsInMarket(
  staff: StaffMember,
): Promise<Read<{ rows: ClientRow[]; elsewhere: ClientRow[] }>> {
  const [read, { map, market, linked }] = await Promise.all([requestClients(), requestCars(staff)]);
  if (read.kind !== "ok") return read;
  const isIn = (r: ClientRow) => inMarket(brandsOf(r.brand_ids, map, linked), market);
  return {
    kind: "ok",
    data: { rows: read.data.filter(isIn), elsewhere: read.data.filter((r) => !isIn(r)) },
  };
}

/** Our own organisations aren't clients, so they are left out. */
export async function loadRecords(staff: StaffMember): Promise<Read<ClientRecords>> {
  const [supabase, log, clients] = [
    await serverClient(),
    await requestLogger(),
    await clientsInMarket(staff),
  ];
  if (clients.kind !== "ok") return clients;
  const isClient = (r: ClientRow) => r.kind === "client";
  const rows = clients.data.rows.filter(isClient);
  const asked = rows.slice(0, MAX_RECORDS);
  const records: ClientRecords["records"] = [];
  for (let i = 0; i < asked.length; i += TOGETHER)
    for (const one of await Promise.all(
      asked.slice(i, i + TOGETHER).map(async (row) => ({
        row,
        read: await readClient(supabase, row.org_id, log),
      })),
    ))
      if (one.read.kind === "ok") records.push({ row: one.row, record: one.read.data });
  if (asked.length > 0 && records.length === 0) return { kind: "failed" };
  return {
    kind: "ok",
    data: {
      records,
      unread: rows.length - records.length,
      elsewhere: clients.data.elsewhere.filter(isClient).length,
    },
  };
}
