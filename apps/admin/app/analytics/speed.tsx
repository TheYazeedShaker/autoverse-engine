import { analyticsCopy } from "./copy";
import { FAST_MS, FINE_MS, speedGrain, speedPoints, type TrafficRow } from "./figures";
import { Lines, niceTop } from "./lines";
import { AsTable, CELL, HEAD, Line, NUMBER } from "./parts";
import type { AnalyticsQuery } from "./query";
import { dayWords, fullDay, hourAt, num, rangeWords, speedWords } from "./words";

// How fast the configurator server sent its pages, as the current admin draws it: the middle page and
// the slowest 1 in 20, by hour for one or two days and by day for more. An hour or day that wasn't
// recorded is a gap, never a 0.

const copy = analyticsCopy.speed;

export function Speed({ rows, query }: { rows: readonly TrafficRow[]; query: AnalyticsQuery }) {
  const points = speedPoints(rows, query);
  const timed = points.filter((p) => p.middle !== null || p.slow !== null);
  if (timed.length === 0) return <Line>{copy.none}</Line>;
  const byHour = speedGrain(query.days) === "hour";
  const middles = points.flatMap((p) => (p.middle === null ? [] : [p.middle]));
  const top = niceTop(Math.max(...timed.map((p) => Math.max(p.middle ?? 0, p.slow ?? 0))));
  const last = points.length - 1;
  const labels = [0, Math.round(last / 2), last].flatMap((i) => points[i] ?? []);
  const short = (at: string) => (byHour ? hourAt(at) : dayWords(at.slice(0, 10)));
  const heads = [
    byHour ? copy.hour : copy.day,
    copy.middle,
    copy.slow,
    copy.requests,
    copy.problems,
  ];
  const count = (n: number | null) => (n === null ? analyticsCopy.missing : num(n));
  return (
    <>
      <div className="flex flex-col gap-3 px-4 py-3">
        <div className="flex gap-2">
          <div
            aria-hidden="true"
            className="text-admin-ink-muted flex h-45 shrink-0 flex-col justify-between text-end text-xs leading-none tabular-nums"
          >
            <span>{speedWords(top)}</span>
            <span>{speedWords(top / 2)}</span>
            <span>0</span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="h-45">
              <Lines
                label={copy.label(rangeWords(query))}
                solid={points.map((p) => p.middle)}
                dashed={points.map((p) => p.slow)}
                top={top}
              />
            </div>
            <div
              aria-hidden="true"
              className="text-admin-ink-muted flex justify-between pt-1 text-xs tabular-nums"
            >
              {labels.map((p) => (
                <span key={p.at}>{short(p.at)}</span>
              ))}
            </div>
          </div>
        </div>
        <p className="text-admin-ink-muted text-xs">
          {middles.length > 0
            ? `${copy.fast(
                num(middles.filter((ms) => ms <= FAST_MS).length),
                num(middles.length),
                byHour ? copy.hours : copy.days,
              )} `
            : null}
          {copy.scale(speedWords(FAST_MS), speedWords(FINE_MS))}
        </p>
      </div>
      <AsTable label={analyticsCopy.asTable}>
        <div
          role="region"
          aria-label={copy.label(rangeWords(query))}
          tabIndex={0}
          className="focus-visible:outline-admin-focus max-h-96 overflow-y-auto focus-visible:outline-2 focus-visible:-outline-offset-2"
        >
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr>
                {heads.map((h, i) => (
                  <th
                    key={h}
                    scope="col"
                    className={`${HEAD} ${i === 0 ? "text-start" : "text-end"} ${i === 3 ? "max-md:hidden" : ""}`}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.at} className="border-admin-line border-t">
                  <th scope="row" className={`${CELL} text-start font-normal whitespace-nowrap`}>
                    {byHour ? hourAt(p.at) : fullDay(p.at.slice(0, 10))}
                  </th>
                  <td className={`${CELL} ${NUMBER}`}>{speedWords(p.middle)}</td>
                  <td className={`${CELL} ${NUMBER}`}>{speedWords(p.slow)}</td>
                  <td className={`${CELL} ${NUMBER} max-md:hidden`}>{count(p.requests)}</td>
                  <td className={`${CELL} ${NUMBER}`}>{count(p.problems)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </AsTable>
    </>
  );
}
