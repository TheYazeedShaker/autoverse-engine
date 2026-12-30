import Link from "../link";
import { Lines, niceTop } from "../../app/analytics/lines";
import { AsTable, CELL, HEAD, NUMBER } from "../../app/analytics/parts";
import type { StaffMember } from "../../lib/auth/decide";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { requestCars } from "../../lib/cars/car-map";
import { EVERYTHING, scopeOf } from "../../lib/cars/directory";
import { count } from "../../lib/commercial/words";
import { overviewCopy } from "../../lib/overview/copy";
import { liveView, readLiveOpens } from "../../lib/overview/live";
import { AreaSkeleton } from "../shell/area-skeleton";
import { Panel, PanelLine } from "./panel";

// "Right now": opens in the last hour and the last 24, by car. It loads apart from the list and the
// figures, and nothing reads it again until somebody presses Refresh.

const copy = overviewCopy.live;
const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Cairo",
  hour: "2-digit",
  minute: "2-digit",
});
const at = (moment: string) => clock.format(new Date(moment));

export const LiveWaiting = () => (
  <Panel id="overview-live" title={copy.title}>
    <div className="px-4 py-4">
      <AreaSkeleton area="overview" label={copy.loading} parts={["line", "line", "line"]} />
    </div>
  </Panel>
);

/** Only for somebody who may open Analytics. Not there while the database has no such read. */
export async function LiveNow({ staff }: { staff: StaffMember }) {
  const [data, { map, market }] = await Promise.all([
    serverClient().then(async (supabase) => readLiveOpens(supabase, await requestLogger())),
    requestCars(staff),
  ]);
  if (data === "missing") return null;
  if (!data)
    return (
      <Panel id="overview-live" title={copy.title}>
        <PanelLine failed>{copy.failed}</PanelLine>
      </Panel>
    );
  const sides = map.state === "ok" ? map.sides : [];
  const scope = scopeOf(sides, { ...EVERYTHING, market: map.state === "ok" ? market : null });
  const view = liveView(data, scope.has, sides);
  const [first, last] = [view.hours[0], view.hours.at(-1)];
  return (
    <Panel
      id="overview-live"
      title={copy.title}
      beside={
        <Link
          href="/analytics?period=today"
          prefetch={false}
          className="admin-link ms-auto flex min-h-11 min-w-11 items-center text-xs font-semibold"
        >
          {copy.all}
        </Link>
      }
    >
      <dl className="grid grid-cols-2 gap-3 px-4 pt-3">
        {(
          [
            [copy.hour, view.lastHour],
            [copy.day, view.lastDay],
          ] as const
        ).map(([name, n]) => (
          <div key={name} className="flex min-w-0 flex-col">
            <dt className="text-admin-ink-muted text-xs">{name}</dt>
            <dd className="text-xl font-semibold tabular-nums">{count(n)}</dd>
          </div>
        ))}
      </dl>
      {view.lastDay > 0 ? (
        <>
          <div className="px-4 pt-3">
            <div className="h-20">
              <Lines
                label={copy.chart}
                solid={view.hours.map((h) => h.opens)}
                dashed={[]}
                top={niceTop(Math.max(...view.hours.map((h) => h.opens)))}
              />
            </div>
            <p
              aria-hidden="true"
              className="text-admin-ink-muted flex justify-between pt-1 text-xs tabular-nums"
            >
              <span>{first ? at(first.at) : null}</span>
              <span>{copy.now}</span>
            </p>
          </div>
          <h3 className="text-admin-ink-muted px-4 pt-3 text-xs font-semibold">{copy.top}</h3>
          <ul className="divide-admin-line divide-y">
            {view.top.map((c) => (
              <li key={c.key}>
                <Link
                  href={`/analytics?${new URLSearchParams({ period: "today", car: c.car })}`}
                  prefetch={false}
                  className="hover:bg-admin-well focus-visible:outline-admin-focus flex min-h-11 items-center justify-between gap-3 px-4 py-2 focus-visible:outline-2 focus-visible:-outline-offset-2"
                >
                  <span className="min-w-0 wrap-anywhere">
                    <span className="font-semibold">{c.name}</span>{" "}
                    <span className="text-admin-ink-muted text-xs">{c.brand}</span>
                  </span>
                  <span className="tabular-nums">{count(c.opens)}</span>
                </Link>
              </li>
            ))}
          </ul>
          <AsTable label={copy.table}>
            <table aria-label={copy.chart} className="w-full">
              <thead>
                <tr>
                  <th scope="col" className={`${HEAD} text-start`}>
                    {copy.from}
                  </th>
                  <th scope="col" className={`${HEAD} text-end`}>
                    {copy.opened}
                  </th>
                </tr>
              </thead>
              <tbody>
                {view.hours.map((h) => (
                  <tr key={h.at} className="border-admin-line border-t">
                    <th scope="row" className={`${CELL} text-start font-normal`}>
                      {h === last ? `${at(h.at)}, ${copy.soFar}` : at(h.at)}
                    </th>
                    <td className={`${CELL} ${NUMBER}`}>{count(h.opens)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </AsTable>
        </>
      ) : null}
      <p className="text-admin-ink-muted border-admin-line mt-3 border-t px-4 py-3 text-xs">
        {view.newest ? copy.newest(at(view.newest)) : copy.quiet}
      </p>
    </Panel>
  );
}
