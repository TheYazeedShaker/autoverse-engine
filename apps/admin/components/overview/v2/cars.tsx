import { Bar } from "../../../app/analytics/parts";
import { analyticsHref } from "../../../app/analytics/query";
import { num, shortChange, trendInk } from "../../../app/analytics/words";
import type { StaffMember } from "../../../lib/auth/decide";
import type { StaffArea } from "../../../lib/auth/roles";
import { askCatalogue, askDays } from "../../../lib/overview/asks";
import { v2Copy } from "../../../lib/overview/copy-v2";
import { marketLines, moversOf } from "../../../lib/overview/week";
import { marketName } from "../../../lib/shell/markets";
import { CarPicture } from "../../car-picture";
import Link from "../../link";
import { Panel, PanelLine } from "../panel";
import { carName } from "./names";
import { MoreLink, placesOf, QUIET, ROW } from "./parts";

/** The cars whose week changed most against the one before. */
export async function Movers({
  staff,
  open,
}: {
  staff: StaffMember;
  open: ReadonlySet<StaffArea>;
}) {
  const copy = v2Copy.movers;
  const [{ dates, rows }, places, catalogue] = await Promise.all([
    askDays(),
    placesOf(staff),
    open.has("catalogue") ? askCatalogue(staff) : null,
  ]);
  const period = { key: "custom", from: dates.week[0], to: dates.week[1] } as const;
  const movers = rows ? moversOf(rows, places.scope.has, places.directory, dates) : [];
  return (
    <Panel
      id="overview-movers"
      title={copy.title}
      beside={<MoreLink href={analyticsHref(period, {})}>{copy.all}</MoreLink>}
    >
      {!rows ? (
        <PanelLine failed>{v2Copy.visits.failed}</PanelLine>
      ) : movers.length === 0 ? (
        <PanelLine>{copy.empty}</PanelLine>
      ) : (
        <ul className="divide-admin-line divide-y">
          {movers.map((m) => {
            const [first] = m.keys;
            if (!first) return null;
            const { listed, name, brand, markets } = carName(m.car, first, places, catalogue);
            const side = listed?.sides.find((s) =>
              m.keys.some((k) => k.brandKey === s.brandKey && k.modelKey === s.modelKey),
            );
            return (
              <li key={m.car}>
                <Link href={analyticsHref(period, { car: m.car })} prefetch={false} className={ROW}>
                  {/* The name beside it says which car it is. */}
                  <span aria-hidden="true" className="w-20 shrink-0">
                    <CarPicture
                      src={side?.picture ?? listed?.picture ?? null}
                      cars={m.keys}
                      label=""
                      className="rounded-md"
                    />
                  </span>
                  <span className="min-w-0 flex-1 wrap-anywhere">
                    <b className="block font-semibold">{name}</b>
                    <span className={QUIET}>{[brand, markets].filter(Boolean).join(", ")}</span>
                  </span>
                  <span className="flex flex-col items-end tabular-nums sm:flex-row sm:items-center sm:gap-4">
                    <span className="text-admin-ink-muted">
                      {copy.went(num(m.before), num(m.week))}
                    </span>
                    <span className={`min-w-14 text-end ${trendInk(m.change)}`}>
                      {shortChange(m.change)}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

const NAMED = 2;

/** The 30 days by market. A configurator that serves two markets is in neither's number. */
export async function Markets({ staff }: { staff: StaffMember }) {
  const copy = v2Copy.markets;
  const [{ rows }, { map, sides, scope, market }] = await Promise.all([askDays(), placesOf(staff)]);
  const lines = rows && map.state === "ok" ? marketLines(rows, sides, scope.marketsOf, market) : [];
  const most = Math.max(1, ...lines.map((l) => l.visits));
  return (
    <Panel
      id="overview-markets"
      title={copy.title}
      beside={<MoreLink href="/analytics">{v2Copy.visits.all}</MoreLink>}
    >
      {!rows || map.state !== "ok" ? (
        <PanelLine failed={map.state !== "hidden"}>
          {!rows ? v2Copy.visits.failed : map.state === "hidden" ? copy.hidden : copy.failed}
        </PanelLine>
      ) : lines.length === 0 ? (
        <PanelLine>{v2Copy.visits.empty}</PanelLine>
      ) : (
        <ul className="divide-admin-line divide-y">
          {lines.map((l) => {
            const names = l.sides.map((s) => s.modelName);
            return (
              <li key={l.key} className="flex min-h-14 flex-col justify-center gap-1.5 px-4 py-2">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 wrap-anywhere">
                    <b className="font-semibold">
                      {l.markets.map(marketName).join(" and ") || copy.unknown}
                    </b>{" "}
                    <span className={QUIET}>
                      {l.markets.length > 1
                        ? copy.shared(
                            names.slice(0, NAMED).join(names.length === NAMED ? " and " : ", "),
                            Math.max(0, names.length - NAMED),
                          )
                        : l.sides.length > 0
                          ? copy.configurators(l.sides.length)
                          : null}
                    </span>
                  </span>
                  <b className="font-semibold tabular-nums">{num(l.visits)}</b>
                </span>
                <Bar value={(100 * l.visits) / most} />
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
