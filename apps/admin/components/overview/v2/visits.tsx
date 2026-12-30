import { AsTable, CELL, HEAD, NUMBER } from "../../../app/analytics/parts";
import { analyticsHref } from "../../../app/analytics/query";
import { dayWords, fullDay, num, shortChange, trendInk } from "../../../app/analytics/words";
import type { StaffMember } from "../../../lib/auth/decide";
import { leftOutWords, sharedUse } from "../../../lib/cars/directory";
import { askDays } from "../../../lib/overview/asks";
import { v2Copy } from "../../../lib/overview/copy-v2";
import { visitsOf, type Bar } from "../../../lib/overview/week";
import { Panel, PanelLine } from "../panel";
import { MoreLink, placesOf, QUIET } from "./parts";

const copy = v2Copy.visits;
const INK: Record<Bar["part"], string> = {
  week: "bg-admin-info",
  older: "bg-admin-line-strong",
  today: "border-admin-line-strong border border-dashed border-b-0",
};

export async function Visits({ staff }: { staff: StaffMember }) {
  const [{ dates, rows }, { scope }] = await Promise.all([askDays(), placesOf(staff)]);
  const week = analyticsHref({ key: "custom", from: dates.week[0], to: dates.week[1] }, {});
  const panel = (children: React.ReactNode) => (
    <Panel
      id="overview-visits"
      title={copy.title}
      beside={<MoreLink href={week}>{copy.all}</MoreLink>}
    >
      {children}
    </Panel>
  );
  if (!rows) return panel(<PanelLine failed>{copy.failed}</PanelLine>);
  const v = visitsOf(rows, scope.has, dates);
  const left = sharedUse(rows, scope);
  const cars = left && {
    ...left,
    cars: new Set(
      rows
        .filter((r) => r.used > 0 && scope.shared(r.brand_id, r.model_id))
        .map((r) => `${r.brand_id}/${r.model_id}`),
    ).size,
  };
  const beside = cars ? <PanelLine>{leftOutWords(cars)}</PanelLine> : null;
  if (v.month === 0)
    return panel(
      <>
        <PanelLine>{copy.empty}</PanelLine>
        {beside}
      </>,
    );
  const most = Math.max(1, ...v.bars.map((b) => b.used ?? 0));
  const figure = (b: Bar) => (b.used === null ? v2Copy.missing : num(b.used));
  const marks = [0, 1, 2, 3, 4].flatMap(
    (i) => v.bars[Math.round((i * (v.bars.length - 1)) / 4)] ?? [],
  );
  return panel(
    <>
      <div className="flex flex-col gap-3 px-4 py-4">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <p>
            <span className="text-4xl leading-tight font-semibold tabular-nums">{num(v.week)}</span>{" "}
            <span className={trendInk(v.change)}>{shortChange(v.change)}</span>
            <span className="text-admin-ink-muted block">{copy.week(num(v.before))}</span>
          </p>
          <p className="sm:text-end">
            <span className="text-xl font-semibold tabular-nums">{num(v.month)}</span>
            <span className="text-admin-ink-muted block">{copy.month}</span>
          </p>
        </div>
        <div
          role="img"
          aria-label={copy.chart(fullDay(dates.from), fullDay(dates.to))}
          className="border-admin-line-strong flex h-40 items-end gap-0.5 border-b sm:gap-1"
        >
          {v.bars.map((b) => (
            <span
              key={b.day}
              data-day={b.part}
              title={(b.part === "today" ? copy.today : copy.day)(dayWords(b.day), figure(b))}
              className={`min-w-0 flex-1 rounded-t-sm ${INK[b.part]}`}
              style={{ height: `${b.used ? Math.max(1.5, (100 * b.used) / most) : 0}%` }}
            />
          ))}
        </div>
        <div aria-hidden="true" className={`${QUIET} flex justify-between tabular-nums`}>
          {marks.map((b) => (
            <span key={b.day}>{dayWords(b.day)}</span>
          ))}
        </div>
      </div>
      {beside}
      <AsTable label={copy.table}>
        <table className="w-full">
          <thead>
            <tr>
              {copy.head.map((h, i) => (
                <th key={h} scope="col" className={`${HEAD} ${i > 0 ? "text-end" : ""}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...v.bars].reverse().map((b) => (
              <tr key={b.day} className="border-admin-line border-t">
                <th scope="row" className={`${CELL} text-start font-normal`}>
                  {dayWords(b.day)}
                  {b.part === "today" ? `, ${copy.soFar}` : ""}
                </th>
                <td className={`${CELL} ${NUMBER}`}>{figure(b)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </AsTable>
    </>,
  );
}
