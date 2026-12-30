import type { StaffArea } from "../../../lib/auth/roles";
import type { CarMap } from "../../../lib/cars/car-map";
import {
  failuresFrom,
  rowsFrom,
  totalsOf,
  type Failure,
  type NgenClient,
  type Row,
  type Totals,
} from "./figures";
import { isIn, isShared, type Places } from "./places";
import type { NgenAnswer } from "./read";

// N-Gen's figures for what was chosen: every client or one, in the market of the top bar. Our own work is
// never part of the clients' figures: it is shown only when it is chosen by name. Pure; load.ts reads.

export interface NgenView {
  answer: NgenAnswer;
  /** The one chosen, and whether the address named one that isn't there. */
  chosen: NgenClient | null;
  unknown: boolean;
  ours: NgenClient | null;
  /** For the filter: every client, whatever is chosen. */
  all: NgenClient[];
  clients: NgenClient[];
  rows: Row[];
  failed: Failure[];
  totals: Totals;
  places: Places;
  market: string | null;
  carMap: CarMap["state"];
  /** Pictures whose market nobody knows, counted in every market. */
  unplaced: number;
  /** Work of several markets with one of them chosen: in none of the figures above, and said. */
  apart: Row[];
  failedApart: number;
  open: ReadonlySet<StaffArea>;
  /** Cairo's, as the figures' days. */
  today: string;
}

export function viewOf(
  answer: NgenAnswer,
  {
    client,
    places,
    market,
    chosenMarket,
    carMap,
    open,
    today,
  }: Pick<NgenView, "places" | "carMap" | "open" | "today"> & {
    client: string | null;
    /** The market to filter by, and the one in the top bar: without the Catalogue nothing can be filtered. */
    market: string | null;
    chosenMarket: string | null;
  },
): NgenView {
  const chosen = answer.clients.find((c) => c.id === client) ?? null;
  const ours = new Set(answer.clients.filter((c) => c.internal).map((c) => c.id));
  const mine = (org: string) => (chosen ? org === chosen.id : !ours.has(org));
  const theirs = rowsFrom(answer).filter((r) => mine(r.client));
  const here = theirs.filter((r) => isIn(places.marketsOfRow(r), market));
  const apart = here.filter((r) => isShared(places.marketsOfRow(r), market));
  const rows = here.filter((r) => !isShared(places.marketsOfRow(r), market));
  const failures = failuresFrom(answer).filter(
    (f) => mine(f.client) && isIn(places.marketsOf(f.client), market),
  );
  const failed = failures.filter((f) => !isShared(places.marketsOf(f.client), market));
  const busy = new Set(here.map((r) => r.client));
  return {
    answer,
    chosen,
    unknown: client !== null && chosen === null,
    ours: answer.clients.find((c) => c.internal) ?? null,
    all: answer.clients,
    clients: chosen
      ? [chosen]
      : answer.clients.filter(
          (c) => !c.internal && (isIn(places.marketsOf(c.id), market) || busy.has(c.id)),
        ),
    rows,
    failed,
    totals: totalsOf(rows, failed),
    places,
    market: chosenMarket,
    carMap,
    unplaced: market
      ? rows.reduce((n, r) => n + (places.marketsOfRow(r).length === 0 ? r.pictures : 0), 0)
      : 0,
    apart,
    failedApart: failures.length - failed.length,
    open,
    today,
  };
}
