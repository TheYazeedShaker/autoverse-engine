import { KpiCard } from "@autoverse/ui";
import Link from "../../components/link";
import { NameLink } from "../../components/name-link";
import type { Directory } from "../../lib/cars/directory";
import type { Loaded } from "../../lib/overview/read";
import { marketName } from "../../lib/shell/markets";
import { list } from "../catalogue/words";
import { analyticsCopy as copy } from "./copy";
import {
  changeOf,
  deviceShares,
  groups,
  HEAT_STEPS,
  heatStep,
  ranked,
  rate,
  SEEN_FROM,
  type Change,
  type Day,
  type GroupFigures,
  type HourGrid,
  type Totals,
  type TotalsRow,
} from "./figures";
import { AsTable, Bar, Bars, CELL, HEAD, Line, NUMBER, Panel } from "./parts";
import { analyticsHref, type AnalyticsQuery } from "./query";
import type { Uptime } from "./read";
import { ShowAll } from "./show-all";
import {
  changeWords,
  cityName,
  countryName,
  dayWords,
  duration,
  fullDay,
  hourWords,
  num,
  percent,
  shortChange,
  trendInk,
  WEEKDAYS,
  type Names,
} from "./words";

// The cards of the approved design that have figures, with the current admin's insight cards in the
// places of the ones that don't. Each takes rows already read and sums already defined (figures.ts).

const help = (key: keyof typeof copy.kpis) => ({
  label: `About ${copy.kpis[key].label.toLowerCase()}`,
  text: copy.kpis[key].help,
});

export function Kpis({
  now,
  before,
  query,
  comparable,
}: {
  now: Totals;
  before: Totals;
  query: AnalyticsQuery;
  comparable: boolean;
}) {
  const card = (key: "sessions" | "opened" | "used" | "time", value: string, change: Change) => (
    <KpiCard
      label={copy.kpis[key].label}
      value={value}
      meta={changeWords(change, query.days) ?? (key === "time" ? copy.kpis.time.meta : undefined)}
      tone={change?.kind === "up" ? "success" : change?.kind === "down" ? "error" : "neutral"}
      help={help(key)}
    />
  );
  const change = (a: number | null, b: number | null) => changeOf(a, b, comparable);
  return (
    <>
      {card("used", num(now.used), change(now.used, before.used))}
      <KpiCard
        label={copy.kpis.seen.label}
        value={now.seen === null ? copy.missing : num(now.seen)}
        meta={
          now.seen === null
            ? copy.notRecorded
            : query.from < SEEN_FROM
              ? copy.seenSince
              : copy.ofOpened(percent(rate(now.seen, now.opens)))
        }
        help={help("seen")}
      />
      {card("opened", num(now.opens), change(now.opens, before.opens))}
      {card("sessions", num(now.sessions), change(now.sessions, before.sessions))}
      {card("time", duration(now.usedSeconds), change(now.usedSeconds, before.usedSeconds))}
    </>
  );
}

/** Requests are counted for the brand shown; `change` is null when it can't be worked out. */
export function TestDrivesCard({
  count,
  change,
  days,
}: {
  /** null: they couldn't be read. */
  count: number | null;
  change: Change;
  days: number;
}) {
  return (
    <KpiCard
      label={copy.kpis.testDrives.label}
      value={count === null ? copy.missing : num(count)}
      meta={count === null ? copy.kpis.testDrives.failed : (changeWords(change, days) ?? undefined)}
      tone={
        count === null || change?.kind === "down"
          ? "error"
          : change?.kind === "up"
            ? "success"
            : "neutral"
      }
      help={help("testDrives")}
    />
  );
}

export function UptimeCard({ uptime }: { uptime: Exclude<Loaded<Uptime>, { state: "hidden" }> }) {
  const words = copy.kpis.uptime;
  const data = uptime.state === "ok" ? uptime.data : null;
  const known = data?.percent ?? null;
  return (
    <KpiCard
      label={words.label}
      value={known === null ? copy.missing : `${known}%`}
      meta={
        !data
          ? words.failed
          : known === null
            ? words.none
            : words.meta(num(data.ok), num(data.checks))
      }
      tone={
        !data || (known !== null && known < 95)
          ? "error"
          : known !== null && known < 99
            ? "warning"
            : "neutral"
      }
      help={help("uptime")}
    />
  );
}

export function Funnel({ now, query }: { now: Totals; query: AnalyticsQuery }) {
  const line = (key: "opened" | "seen" | "used", value: number | null) => {
    const share = rate(value, now.opens);
    return {
      key,
      name: copy.kpis[key].label,
      figure:
        value === null
          ? copy.notRecorded
          : key === "opened" || share === null
            ? num(value)
            : `${num(value)} · ${percent(share)}`,
      bar: share ?? 0,
    };
  };
  return (
    <Panel id="analytics-funnel" title={copy.funnel.title}>
      <div className="flex flex-col gap-3 px-4 py-3">
        <Bars rows={[line("opened", now.opens), line("seen", now.seen), line("used", now.used)]} />
        {query.from < SEEN_FROM ? (
          <p className="text-admin-ink-muted text-xs">
            {copy.kpis.seen.label}: {copy.seenSince.toLowerCase()}
          </p>
        ) : null}
      </div>
    </Panel>
  );
}

export function DaysTable({ days, before }: { days: readonly Day[]; before: readonly Day[] }) {
  const cell = (n: number | null) => (
    <td className={`${CELL} ${NUMBER}`}>{n === null ? copy.missing : num(n)}</td>
  );
  return (
    <AsTable label={copy.asTable}>
      <div
        role="region"
        aria-label={copy.daily.title}
        tabIndex={0}
        className="focus-visible:outline-admin-focus max-h-96 overflow-y-auto focus-visible:outline-2 focus-visible:-outline-offset-2"
      >
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr>
              {[
                copy.daily.day,
                copy.kpis.used.label,
                copy.kpis.seen.label,
                copy.kpis.opened.label,
                copy.kpis.sessions.label,
              ].map((h, i) => (
                <th
                  key={h}
                  scope="col"
                  className={`${HEAD} ${i === 0 ? "text-start" : "text-end"}`}
                >
                  {h}
                </th>
              ))}
              <th scope="col" className={`${HEAD} text-end max-md:hidden`}>
                {copy.daily.before}
              </th>
            </tr>
          </thead>
          <tbody>
            {days.map((d, i) => (
              <tr key={d.day} className="border-admin-line border-t">
                <th scope="row" className={`${CELL} text-start font-normal whitespace-nowrap`}>
                  <span className="max-md:hidden">{fullDay(d.day)}</span>
                  <span className="md:hidden">{dayWords(d.day)}</span>
                </th>
                {cell(d.used)}
                {cell(d.seen)}
                {cell(d.opens)}
                {cell(d.sessions)}
                <td className={`${CELL} ${NUMBER} text-admin-ink-muted max-md:hidden`}>
                  {before[i]?.used == null ? copy.missing : num(before[i].used)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AsTable>
  );
}

function Spark({ values }: { values: readonly (number | null)[] }) {
  const top = Math.max(1, ...values.map((v) => v ?? 0));
  const step = values.length > 1 ? 100 / (values.length - 1) : 0;
  const path = values
    .map((v, i) =>
      v === null
        ? ""
        : `${i === 0 || values[i - 1] === null ? "M" : "L"}${(i * step).toFixed(1)} ${(22 - (v / top) * 20).toFixed(1)}`,
    )
    .join("");
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 24"
      preserveAspectRatio="none"
      fill="none"
      className="stroke-admin-ink block h-6 w-full"
    >
      <path d={path} strokeWidth="1.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const MODELS_SHOWN = 10;

/** The models, or the brands with each one's own line of days. */
export function GroupTable({
  by,
  now,
  before,
  comparable,
  query,
  names,
  directory,
  days,
  notCounted,
}: {
  by: "brand" | "model";
  now: readonly TotalsRow[];
  before: readonly TotalsRow[];
  comparable: boolean;
  query: AnalyticsQuery;
  names: Names;
  directory: Directory;
  /** Uses per day of a brand (its address value); null when they can't be shown. */
  days?: (brand: string) => readonly (number | null)[] | null;
  /** A car whose visits are in no total here: it is listed, without a share. */
  notCounted?: (brandId: string, modelId: string) => boolean;
}) {
  const words = by === "brand" ? copy.brands : copy.models;
  const id = `analytics-${by}s`;
  const rows = groups(by, now, before, comparable, directory.brandParam);
  const most = Math.max(1, ...rows.map((r) => r.used));
  const spark = by === "brand" && query.days > 1;
  const total = rows.reduce(
    (n, r) => n + (r.modelId !== null && notCounted?.(r.brandId, r.modelId) ? 0 : r.used),
    0,
  );
  const side = "max-md:hidden";

  const draw = (r: GroupFigures) => {
    const own = names.brand(r.brandId);
    const brand = by === "brand" ? (directory.sharedBrand(r.brandId) ?? own) : own;
    const name = r.modelId === null ? brand : names.model(r.brandId, r.modelId);
    const markets = r.modelId === null ? [] : directory.sideMarkets(r.brandId, r.modelId);
    const left = r.modelId !== null && notCounted?.(r.brandId, r.modelId);
    const values = spark ? days?.(directory.brandParam(r.brandId)) : null;
    return (
      <tr key={`${r.brandId}/${r.modelId ?? ""}`} className="border-admin-line border-t">
        <th scope="row" className={`${CELL} text-start font-semibold break-words`}>
          <NameLink
            name={name}
            href={
              r.modelId === null
                ? directory.brandHref(r.brandId)
                : directory.carHref(r.brandId, r.modelId)
            }
          />
          {by === "model" && !query.brand && !query.car ? (
            <span className="text-admin-ink-muted text-xs font-normal">
              {" · "}
              <NameLink name={brand} href={directory.brandHref(r.brandId)} />
            </span>
          ) : null}
          {markets.length > 0 ? (
            <span className="text-admin-ink-muted text-xs font-normal">
              {" "}
              · {list(markets.map(marketName))}
            </span>
          ) : null}
          <span className={`block text-xs md:hidden ${trendInk(r.change)}`}>
            {shortChange(r.change)}
          </span>
        </th>
        <td className={`${CELL} ${NUMBER} font-semibold`}>{num(r.used)}</td>
        <td className={`${CELL} ${side} w-1/6`}>
          <span className="flex items-center gap-2">
            <Bar value={(r.used / most) * 100} />
            <span className="text-admin-ink-muted w-10 shrink-0 text-end text-xs tabular-nums">
              {percent(total > 0 && !left ? (r.used / total) * 100 : null)}
            </span>
          </span>
        </td>
        <td className={`${CELL} ${NUMBER} ${side}`}>{percent(r.usedRate)}</td>
        <td className={`${CELL} ${NUMBER} max-lg:hidden`}>
          {r.seen === null ? copy.missing : num(r.seen)}
        </td>
        <td className={`${CELL} ${NUMBER} text-admin-ink-muted`}>{num(r.opens)}</td>
        <td className={`${CELL} ${NUMBER} max-lg:hidden`}>{duration(r.visitSeconds)}</td>
        {spark ? (
          <td className={`${CELL} w-1/6 max-lg:hidden`}>
            {values ? <Spark values={values} /> : copy.missing}
          </td>
        ) : null}
        <td className={`${CELL} ${NUMBER} ${side} whitespace-nowrap ${trendInk(r.change)}`}>
          {shortChange(r.change)}
        </td>
        <td className={`${CELL} text-end`}>
          <Link
            href={analyticsHref(
              query,
              r.modelId === null
                ? { brand: directory.brandParam(r.brandId) }
                : { car: directory.carParam(r.brandId, r.modelId) },
            )}
            prefetch={false}
            aria-label={copy.models.figuresOf(name)}
            className="admin-link inline-flex min-h-11 min-w-11 items-center justify-end text-xs"
          >
            {copy.models.figures}
          </Link>
        </td>
      </tr>
    );
  };

  const head = (label: string, className = "") => (
    <th scope="col" className={`${HEAD} ${className}`}>
      {label}
    </th>
  );
  const first = rows.slice(0, by === "model" ? MODELS_SHOWN : undefined).map(draw);
  return (
    <Panel id={id} title={words.title} help={copy.models.shareHelp}>
      {rows.length === 0 ? (
        <Line>{copy.nothing}</Line>
      ) : (
        <table aria-labelledby={id} className="w-full border-collapse">
          <thead>
            <tr>
              {head(by === "brand" ? copy.brands.brand : copy.models.model, "text-start")}
              {head(copy.kpis.used.label, "text-end")}
              {head(copy.models.share, `text-start ${side}`)}
              {head(copy.models.rate, `text-end ${side}`)}
              {head(copy.kpis.seen.label, "text-end max-lg:hidden")}
              {head(copy.kpis.opened.label, "text-end")}
              {head(copy.models.time, "text-end max-lg:hidden")}
              {spark ? head(copy.brands.overTime, "text-start max-lg:hidden") : null}
              {head(copy.models.trend, `text-end ${side}`)}
              <th scope="col" className={HEAD}>
                <span className="sr-only">{copy.models.figures}</span>
              </th>
            </tr>
          </thead>
          {rows.length > first.length ? (
            <ShowAll
              first={first}
              rest={rows.slice(first.length).map(draw)}
              more={copy.models.all(rows.length)}
              fewer={copy.models.fewer}
              columns={9}
            />
          ) : (
            <tbody>{first}</tbody>
          )}
        </table>
      )}
    </Panel>
  );
}

export function Where({ now }: { now: readonly TotalsRow[] }) {
  const cities = ranked(now.map((r) => r.cities));
  const countries = ranked(now.map((r) => r.countries));
  const list = (rows: typeof cities, limit: number, name: (n: string) => string) => {
    const most = Math.max(1, ...rows.map((r) => r.count));
    return (
      <Bars
        rows={rows.slice(0, limit).map((r) => ({
          key: r.name,
          name: name(r.name),
          figure: `${num(r.count)} · ${percent(r.share)}`,
          bar: (r.count / most) * 100,
        }))}
      />
    );
  };
  return (
    <Panel id="analytics-where" title={copy.where.title}>
      {cities.length === 0 && countries.length === 0 ? (
        <Line>{copy.where.none}</Line>
      ) : (
        <div className="flex flex-col gap-3 px-4 py-3">
          <div className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <h3 className="text-admin-ink-muted text-xs font-semibold">{copy.where.countries}</h3>
              {list(countries, 6, countryName)}
            </div>
            <div className="flex flex-col gap-2">
              <h3 className="text-admin-ink-muted text-xs font-semibold">{copy.where.cities}</h3>
              {list(cities, 10, cityName)}
            </div>
          </div>
          <p className="text-admin-ink-muted text-xs">{copy.where.credit}</p>
        </div>
      )}
    </Panel>
  );
}

export function Devices({ now }: { now: readonly TotalsRow[] }) {
  const rows = deviceShares(now);
  return (
    <Panel id="analytics-devices" title={copy.devices.title}>
      {rows.length === 0 ? (
        <Line>{copy.devices.none}</Line>
      ) : (
        <div className="flex flex-col gap-3 px-4 py-3">
          <Bars
            rows={rows.map((d) => ({
              key: d.name,
              name: copy.devices[d.name],
              figure: `${num(d.count)} · ${d.share}%`,
              bar: d.share,
            }))}
          />
          <p className="text-admin-ink-muted text-xs">{copy.devices.note}</p>
        </div>
      )}
    </Panel>
  );
}

// One ink at rising strength: a step is told from its neighbours by lightness alone, in both themes.
const HEAT = [
  "bg-admin-line",
  "bg-admin-ink/25",
  "bg-admin-ink/40",
  "bg-admin-ink/60",
  "bg-admin-ink/80",
  "bg-admin-ink",
];

export function Hours({ hours }: { hours: HourGrid }) {
  const { grid, most, busiest } = hours;
  if (!busiest) return <Line>{copy.nothing}</Line>;
  const said = copy.hours.busiest(WEEKDAYS[busiest.dow] ?? "", hourWords(busiest.hour), num(most));
  return (
    <>
      <div className="flex flex-col gap-2 px-4 py-3">
        <div role="img" aria-label={`${copy.hours.zone} ${said}`} className="flex flex-col gap-0.5">
          {grid.map((row, dow) => (
            <div key={WEEKDAYS[dow]} className="flex items-center gap-0.5">
              <span className="text-admin-ink-muted w-8 shrink-0 text-xs">
                {WEEKDAYS[dow]?.slice(0, 3)}
              </span>
              {row.map((opens, hour) => (
                <span
                  key={hour}
                  title={`${WEEKDAYS[dow]}, ${hourWords(hour)}: ${num(opens)}`}
                  className={`h-5 min-w-0 flex-1 rounded-xs ${HEAT[heatStep(opens, most)]}`}
                />
              ))}
            </div>
          ))}
          <div className="text-admin-ink-muted flex gap-0.5 text-xs">
            <span className="w-8 shrink-0" />
            {[0, 6, 12, 18].map((h) => (
              <span key={h} className="flex-1">
                {hourWords(h)}
              </span>
            ))}
          </div>
        </div>
        <div className="text-admin-ink-muted flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          <span>{said}</span>
          <span aria-hidden="true" className="ms-auto flex items-center gap-1">
            {copy.hours.quieter}
            {Array.from({ length: HEAT_STEPS + 1 }, (_, i) => (
              <span key={i} className={`size-3 rounded-xs ${HEAT[i]}`} />
            ))}
            {copy.hours.busier}
          </span>
        </div>
      </div>
      <AsTable label={copy.asTable}>
        <table aria-labelledby="analytics-hours" className="w-full border-collapse text-xs">
          <thead>
            <tr>
              <th scope="col" className="text-admin-ink-muted py-2 ps-4 text-start font-semibold">
                {copy.hours.hour}
              </th>
              {WEEKDAYS.map((d) => (
                <th
                  key={d}
                  scope="col"
                  className="text-admin-ink-muted px-0.5 py-2 text-end font-semibold last:pe-4"
                >
                  <abbr title={d} className="no-underline">
                    {d.slice(0, 3)}
                  </abbr>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 24 }, (_, hour) => (
              <tr key={hour} className="border-admin-line border-t">
                <th scope="row" className="py-1 ps-4 text-start font-normal whitespace-nowrap">
                  {hourWords(hour)}
                </th>
                {grid.map((row, dow) => (
                  <td key={dow} className="px-0.5 py-1 text-end tabular-nums last:pe-4">
                    {num(row[hour] ?? 0)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </AsTable>
    </>
  );
}
