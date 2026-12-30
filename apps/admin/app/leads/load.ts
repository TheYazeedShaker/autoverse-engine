import type { SupabaseClient } from "@supabase/supabase-js";
import type { StaffMember } from "../../lib/auth/decide";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { requestCars } from "../../lib/cars/car-map";
import type { Logger } from "../../lib/log";
import { chosenMarket } from "../../lib/shell/context";
import { openAreas } from "../../lib/shell/open-areas";
import { requestClients } from "../clients/request";
import { NEW_READ_SIZE, readNewLeads, type LeadListRow, type LeadsPage } from "./inbox/inbox-read";
import type { ExportRequest, NewLeadsRequest } from "./inbox/types";
import { OLDER_READ_SIZE, readOlderLeads, type OlderLead } from "./older-read";
import { daysToRead, PAGE_SIZE, type LeadsQuery } from "./query";
import {
  aboutThem,
  figuresOf,
  inMarket,
  matches,
  newestFirst,
  optionsOf,
  rowMaker,
  type LeadFigures,
  type LeadRow,
  type Option,
} from "./rows";

// The leads are kept in two places, each with its own read, newest first. One list of both, with
// filters neither read has (brand, car, one market for all), is made here: each is read up to a cap for
// the days asked, on the server, and only the page shown goes on. Past the cap the page says that only
// the newest are here. A source that fails leaves the other's leads, and the page says so.

/** At most this many reads of each: 500 new leads and 600 older ones. */
const NEW_PAGES = 5;
const OLDER_PAGES = 3;

/** Why a source's leads aren't here; capped: only its newest are. */
export type SourceState = "ok" | "capped" | "missing" | "failed" | "refused";
type Source<T, M = unknown> = { state: SourceState; rows: T[]; first: M | null };
type Page<T, M = unknown> =
  { rows: T[]; total: number; said?: M } | { why: "missing" | "failed" | "refused" };

/** The first page, then the rest at once. A later page that fails is a source that failed. */
async function every<T, M = unknown>(
  size: number,
  pages: number,
  read: (offset: number) => Promise<Page<T, M>>,
): Promise<Source<T, M>> {
  const first = await read(0);
  if ("why" in first) return { state: first.why, rows: [], first: null };
  const said = first.said ?? null;
  const more = Math.max(0, Math.min(pages, Math.ceil(first.total / size)) - 1);
  const rest = await Promise.all(Array.from({ length: more }, (_, i) => read((i + 1) * size)));
  const rows = [...first.rows];
  for (const page of rest) {
    if ("why" in page) return { state: page.why, rows: [], first: said };
    rows.push(...page.rows);
  }
  return { state: first.total > size * pages ? "capped" : "ok", rows, first: said };
}

type Days = { from: string; to: string };

const allNew = (supabase: SupabaseClient, market: string | null, days: Days, log: Logger) =>
  every<LeadListRow, LeadsPage>(NEW_READ_SIZE, NEW_PAGES, async (offset) => {
    const asked = { market, type: null, status: null, ...days };
    const page = await readNewLeads(supabase, asked, { offset }, log);
    if (page.kind === "ok")
      return { rows: page.data.leads, total: page.data.total, said: page.data };
    return { why: page.kind === "not_found" ? "failed" : page.kind };
  });

const allOlder = (supabase: SupabaseClient, days: Days, log: Logger) =>
  every<OlderLead>(OLDER_READ_SIZE, OLDER_PAGES, async (offset) => {
    const page = await readOlderLeads(supabase, days, offset, log);
    return page.kind === "ok" ? { rows: page.leads, total: page.total } : { why: page.kind };
  });

export interface LeadsData {
  market: string | null;
  /** Whether the older leads can follow the market: only the Catalogue says where a car is sold. */
  marketKnown: boolean;
  sources: { new: SourceState; older: SourceState };
  figures: LeadFigures;
  options: { brands: Option[]; cars: Option[] };
  /** One page of what the filters match. */
  rows: (LeadRow & { client: { id: string; name: string } | null })[];
  total: number;
  /** Whether the person may reveal and export. */
  mayWork: boolean;
  /** What an export would hold, for a person who may export; "narrowed": it can't follow a brand or a car. */
  download: Download | "narrowed" | null;
  now: number;
}

/** The most of each kind one file holds: both functions' own limit. */
export const EXPORT_MAX = 500;

export interface Download {
  request: ExportRequest;
  leads: number;
  older: number;
  /** At most: two older requests can be one person's, and their numbers aren't here to tell. */
  people: number;
  tooMany: boolean;
  /** The list has older requests that can't be exported now. */
  olderLeftOut: boolean;
}

export async function loadLeads(
  staff: StaffMember,
  query: LeadsQuery,
  {
    olderOpen = false,
    download = true,
  }: {
    /** Older requests can be worked, and so exported. */
    olderOpen?: boolean;
    /** false: for a page that offers no export, so what one would hold isn't asked for. */
    download?: boolean;
  } = {},
): Promise<{ kind: "refused" | "failed" } | { kind: "ok"; data: LeadsData }> {
  const [supabase, log] = [await serverClient(), await requestLogger()];
  // The market is known at once; where the cars are isn't needed to ask for the leads.
  const market = await chosenMarket(staff.userId);
  const now = new Date();
  const days = daysToRead(query, now);
  const { type, status } = query;
  // The days the list reads, so the file holds no lead that it doesn't show.
  const asked: NewLeadsRequest = { market, type, status, ...days };
  const sameAsList = !type && !status;
  const [{ map, linked }, fresh, older, file, clients] = await Promise.all([
    requestCars(staff),
    allNew(supabase, market, days, log),
    allOlder(supabase, days, log),
    // The export has its own filters, so what it would hold is asked for with exactly those; the list's own
    // first read says it when they are the same.
    download && !sameAsList ? readNewLeads(supabase, asked, { limit: 1 }, log) : null,
    openAreas(staff).then((open) => (open.has("clients") ? requestClients() : null)),
  ]);
  if (fresh.state === "refused" || older.state === "refused") return { kind: "refused" };
  if (older.state === "failed" && fresh.state === "failed") return { kind: "failed" };

  const sides = map.state === "ok" ? map.sides : [];
  const make = rowMaker(sides, linked);
  const here = newestFirst([
    ...fresh.rows.map(make.fromNew),
    ...older.rows.map(make.fromOlder),
  ]).filter((r) => inMarket(r, market));
  const about = here.filter(aboutThem(sides, query));
  const found = about.filter((r) => matches(r, query));
  const theirs = (clients?.kind === "ok" ? clients.data : []).filter((c) => c.kind === "client");
  const start = (query.page - 1) * PAGE_SIZE;
  // Whether the person may work a lead is the same whatever the filters: the list's first read knows it.
  const counts = file ? (file.kind === "ok" ? file.data : null) : sameAsList ? fresh.first : null;
  const mayWork = (counts ?? fresh.first)?.can_work ?? false;
  return {
    kind: "ok",
    data: {
      market,
      marketKnown: map.state === "ok",
      sources: { new: fresh.state, older: older.state },
      figures: figuresOf(about, now.getTime()),
      options: optionsOf(here),
      rows: found.slice(start, start + PAGE_SIZE).map((r) => {
        const [client, another] = theirs.filter((c) =>
          c.brand_ids.some((id) => r.brandKeys.includes(id)),
        );
        // A brand two clients hold doesn't say whose lead it is.
        return {
          ...r,
          client: client && !another ? { id: client.org_id, name: client.name } : null,
        };
      }),
      total: found.length,
      mayWork,
      download:
        download && mayWork && counts
          ? downloadOf({
              found,
              fresh: { ...counts, asked },
              narrowed: Boolean(query.brand || query.car),
              olderOpen,
            })
          : null,
      now: now.getTime(),
    },
  };
}

/** The list as an export: the new leads by their filters, the older ones by their numbers. */
export function downloadOf({
  found,
  fresh,
  narrowed,
  olderOpen,
}: {
  found: readonly LeadRow[];
  fresh: { asked: NewLeadsRequest; total: number; people: number };
  /** By brand or car, which the new leads' export can't follow. */
  narrowed: boolean;
  olderOpen: boolean;
}): Download | "narrowed" {
  if (narrowed && found.some((r) => !r.older)) return "narrowed";
  const theirs = found.flatMap((r) => (r.olderId ? [Number(r.olderId)] : []));
  const older = olderOpen ? theirs : [];
  const [total, people] = narrowed ? [0, 0] : [fresh.total, fresh.people];
  return {
    request: { fresh: total > 0 ? fresh.asked : null, older },
    leads: total + older.length,
    older: older.length,
    people: people + older.length,
    tooMany: total > EXPORT_MAX || older.length > EXPORT_MAX,
    olderLeftOut: !olderOpen && theirs.length > 0,
  };
}
