import { AreaSkeleton } from "../../../components/shell/area-skeleton";
import { KpiCard } from "@autoverse/ui";
import Link from "../../../components/link";
import { Suspense } from "react";
import type { StaffMember } from "../../../lib/auth/decide";
import type { CarMap } from "../../../lib/cars/car-map";
import { dateIn } from "../../../lib/overview/figures";
import { openAreas } from "../../../lib/shell/open-areas";
import { Line, Panel } from "../parts";
import { ngenCopy as copy } from "./copy";
import { lastsUntil } from "./figures";
import { placesOf } from "./places";
import { ngenHref } from "./query";
import { ngenIsOpen, requestNgen } from "./request";
import { Daily, Figures, Problems, Rankings } from "./sections";
import { viewOf } from "./view";
import { lastsWords } from "./words";

// The same figures for one client, on its page's AI Studio tab. The database is asked for that client only.
// A client is one company whatever the market, so the top bar's market doesn't cut it.

interface Props {
  staff: StaffMember;
  client: string;
  map: CarMap;
  linked: boolean;
}

export async function NgenOnClient(props: Props) {
  if (!(await ngenIsOpen(props.staff))) return null;
  return (
    <Suspense fallback={<AreaSkeleton area="analytics" label={copy.loading} parts={["panels"]} />}>
      <Loaded {...props} />
    </Suspense>
  );
}

const DAYS = 30;

async function Loaded({ staff, client, map, linked }: Props) {
  const [answer, open] = await Promise.all([requestNgen(DAYS, client), openAreas(staff)]);
  const nothing = !answer
    ? copy.failed
    : answer === "missing"
      ? copy.missing
      : answer.clients.length === 0
        ? copy.noPictures
        : null;
  if (!answer || answer === "missing" || nothing)
    return (
      <Panel id="client-ngen" title={copy.one.title}>
        <Line>{nothing}</Line>
      </Panel>
    );
  const view = viewOf(answer, {
    client,
    places: placesOf(map, linked, new Map()),
    market: null,
    chosenMarket: null,
    carMap: map.state,
    open,
    today: dateIn("Africa/Cairo", new Date()),
  });
  const lasts = view.chosen && lastsWords(lastsUntil(view.chosen, view.today));
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h3 className="font-semibold">{copy.one.title}</h3>
        <Link
          href={ngenHref({ client })}
          prefetch={false}
          className="admin-link text-dense inline-flex min-h-11 items-center"
        >
          {copy.one.all}
        </Link>
      </div>
      {lasts && !view.chosen?.internal ? (
        <KpiCard label={copy.one.lasts} value={lasts.until} meta={lasts.pace ?? undefined} />
      ) : null}
      <Figures view={view} />
      <Daily view={view} />
      <Rankings view={view} />
      <Problems view={view} />
    </>
  );
}
