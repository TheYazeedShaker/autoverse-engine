import { KpiCard } from "@autoverse/ui";
import type { ReactNode } from "react";
import { AsTable, Bar, Bars, CELL, HEAD, NUMBER } from "../../analytics/parts";
import { cityName, countryName, nameOf, num } from "../../analytics/words";
import { daysIn, monthBefore, monthName, monthYear } from "./month";
import { MonthChart } from "./month-chart";
import type { CarFigures, Figures, NgenFigures, ReportCar } from "./shape";
import {
  carNames,
  isRest,
  marketOf,
  monthsOf,
  named,
  percentOf,
  severalMarkets,
  storyOf,
  usedCars,
  type Months,
  type Named,
} from "./story";
import { english } from "./words-en";

// The report itself, one component for both readers: the client by the private link, and us before it is sent, so what
// is checked is what arrives. White paper in both themes, one column on a phone, and it prints. A service the client
// doesn't have isn't mentioned.

const w = english;
const CARS_SHOWN = 12;
const DAY = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Cairo",
  day: "numeric",
  month: "long",
  year: "numeric",
});
const DATE = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "long" });

export interface ReportProps {
  client: string;
  /** Its first day. */
  month: string;
  note: string | null;
  figures: Figures;
  /** When it was sent, or now for one that wasn't. */
  preparedAt: string;
  /** The last day counted, for a month that is still running. */
  upTo?: number | undefined;
  /** The client's own page: its title is the page's. */
  alone?: boolean;
}

export function Report({ client, month, note, figures, preparedAt, upTo, alone }: ReportProps) {
  const { cars, ngen } = figures;
  const [story, months] = [storyOf(month, figures), monthsOf(month)];
  const [Title, Head] = alone ? (["h1", "h2"] as const) : (["h3", "h4"] as const);
  const section = (title: string, note: string | null, children: ReactNode) => (
    <Part key={title} head={<Head className="text-base font-semibold">{title}</Head>} note={note}>
      {children}
    </Part>
  );
  const chart = cars ? (cars.days ? "used" : null) : ngen ? "pictures" : null;
  return (
    <article className="report-sheet @container text-dense min-w-0" lang="en" dir="ltr">
      <header className="flex flex-col gap-5 px-4 pt-6 pb-2 @3xl:px-8 @3xl:pt-8">
        <p className="flex flex-col">
          <b className="font-semibold break-words">{client}</b>
          <span className="text-admin-ink-muted">{monthYear(month)}</span>
        </p>
        <div className="flex flex-col gap-3">
          <Title className="max-w-2xl text-2xl leading-tight font-semibold text-balance break-words @3xl:text-3xl">
            {story.title}
          </Title>
          {story.lead ? (
            <p className="text-admin-ink-muted max-w-prose text-base break-words">{story.lead}</p>
          ) : null}
        </div>
        {story.kpis.length > 0 ? (
          <div className="grid grid-cols-1 gap-3 @sm:grid-cols-2 @3xl:grid-cols-4">
            {story.kpis.map((kpi) => (
              <KpiCard key={kpi.label} {...kpi} />
            ))}
          </div>
        ) : null}
      </header>
      {note ? (
        <section className="bg-admin-well mx-4 my-4 flex flex-col gap-1.5 rounded-lg px-4 py-4 @3xl:mx-8">
          <Head className="text-base font-semibold">{w.note}</Head>
          <p className="max-w-prose text-base break-words whitespace-pre-line">{note}</p>
        </section>
      ) : null}
      {chart
        ? section(
            w.chart[chart],
            null,
            <Days
              month={month}
              days={(chart === "used" ? cars?.days : ngen?.days) ?? []}
              before={(chart === "used" ? cars?.days_before : null) ?? null}
              upTo={upTo}
            />,
          )
        : null}
      {cars && usedCars(cars).length > 0
        ? section(
            w.cars.title,
            months.days[0] !== months.days[1] &&
              usedCars(cars).some((c) => changeOf(c, cars, months) !== null)
              ? w.cars.notePerDay(months.than)
              : w.cars.note,
            <Cars cars={cars} months={months} />,
          )
        : null}
      {cars && cars.days === undefined && cars.used > 0
        ? section(
            w.few.title,
            null,
            <p className="text-admin-ink-muted max-w-prose pt-2">{w.few.text(monthName(month))}</p>,
          )
        : null}
      {cars?.days ? (
        <>
          <Pair>
            {section(
              w.colours,
              w.coloursNote,
              <NameBars
                rows={named(cars.colours, (id) => nameOf(id, "model"), w.names)}
                none={w.names.nobody}
              />,
            )}
            {section(
              w.trims,
              w.trimsNote,
              <NameBars
                rows={named(cars.trims, (id) => nameOf(id, "model"), w.names)}
                none={w.names.nobody}
              />,
            )}
          </Pair>
          <Pair>
            {section(w.places, w.placesNote, <Places cars={cars} />)}
            {section(w.sites, w.sitesNote, <Sites cars={cars} />)}
          </Pair>
        </>
      ) : null}
      {cars && cars.test_drives !== null
        ? section(
            w.drives.title,
            cars.test_drives > 0 ? w.drives.note : null,
            <Drives cars={cars} month={month} />,
          )
        : null}
      {ngen ? (
        <Pair>
          {section(
            cars ? w.ngen.title : w.ngen.alone,
            cars ? w.ngen.made(ngen.people, ngen.pictures, ngen.tokens) : null,
            <Tokens ngen={ngen} />,
          )}
          {ngen.pictures > 0
            ? section(
                w.ngen.cars,
                null,
                <NameBars
                  rows={named(ngen.cars, (car) => car, { ...w.names, unknown: w.names.noCar })}
                />,
              )
            : null}
        </Pair>
      ) : null}
      <footer className="border-admin-line text-admin-ink-muted flex flex-col gap-2 border-t px-4 py-6 text-xs @3xl:px-8">
        <Head className="text-admin-ink font-semibold">{w.counted.title}</Head>
        <ul className="flex max-w-prose list-disc flex-col gap-1 ps-4">
          {(cars ? [w.counted.used, w.counted.visit, w.counted.ours] : [w.counted.tests]).map(
            (line) => (
              <li key={line}>{line}</li>
            ),
          )}
        </ul>
        <p>{w.prepared(DAY.format(new Date(preparedAt)))}</p>
      </footer>
    </article>
  );
}

// ---- the parts

function Part({
  head,
  note,
  children,
}: {
  head: ReactNode;
  note: string | null;
  children: ReactNode;
}) {
  return (
    <section className="border-admin-line min-w-0 border-t px-4 py-5 @3xl:px-8">
      {head}
      {note ? <p className="text-admin-ink-muted text-xs">{note}</p> : null}
      {children}
    </section>
  );
}

/** Two parts side by side where there is room. */
const Pair = ({ children }: { children: ReactNode }) => (
  <div className="grid grid-cols-1 @3xl:grid-cols-2">{children}</div>
);

function NameBars({ rows, none = w.names.unknown }: { rows: readonly Named[]; none?: string }) {
  const most = Math.max(1, ...rows.map((r) => r.n));
  return (
    <div className="pt-3">
      {rows.length === 0 ? (
        <p className="text-admin-ink-muted">{none}</p>
      ) : (
        <Bars
          rows={rows.map((r) => ({
            key: r.key,
            name: r.name,
            figure: num(r.n),
            bar: (100 * r.n) / most,
          }))}
        />
      )}
    </div>
  );
}

function Days({
  month,
  days,
  before,
  upTo,
}: {
  month: string;
  days: readonly number[];
  before: readonly number[] | null;
  upTo: number | undefined;
}) {
  const length = Math.max(daysIn(month), before ? daysIn(monthBefore(month)) : 0);
  const at = (values: readonly number[], last = values.length) =>
    Array.from({ length }, (_, i) => (i < last ? (values[i] ?? null) : null));
  const [now, was] = [at(days, upTo), at(before ?? [])];
  const [name, than] = [monthName(month), before ? monthName(monthBefore(month)) : null];
  return (
    <>
      <MonthChart
        label={w.chart.label(name, than)}
        pick={w.chart.pick}
        month={name}
        before={than}
        days={now}
        daysBefore={was}
      />
      <div className="-mx-4 pt-3 print:hidden">
        <AsTable label={w.chart.table}>
          <div
            tabIndex={0}
            role="region"
            aria-label={w.chart.numbers}
            className="focus-visible:outline-admin-focus max-h-60 overflow-y-auto focus-visible:outline-2 focus-visible:-outline-offset-2"
          >
            <table className="w-full border-collapse">
              <caption className="sr-only">{w.chart.numbers}</caption>
              <thead>
                <tr className="border-admin-line border-b">
                  <th scope="col" className={`${HEAD} text-start`}>
                    {w.chart.day}
                  </th>
                  <th scope="col" className={`${HEAD} text-end`}>
                    {name}
                  </th>
                  {than ? (
                    <th scope="col" className={`${HEAD} text-end`}>
                      {than}
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {now.map((n, i) => (
                  <tr key={i} className="border-admin-line border-b last:border-b-0">
                    <th scope="row" className={`${CELL} text-start font-normal`}>
                      {i + 1}
                    </th>
                    <td className={`${CELL} ${NUMBER}`}>{n === null ? "" : num(n)}</td>
                    {than ? (
                      <td className={`${CELL} ${NUMBER}`}>
                        {was[i] === null ? "" : num(was[i] ?? 0)}
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </AsTable>
      </div>
    </>
  );
}

function Cars({ cars, months }: { cars: CarFigures; months: Months }) {
  const [used, all] = [usedCars(cars), cars.list ?? []];
  const [markets, nameIt] = [severalMarkets(all), carNames(all)];
  const [shown, rest] = [used.slice(0, CARS_SHOWN), used.slice(CARS_SHOWN)];
  const most = Math.max(1, ...shown.map((c) => c.used));
  const unused = all.length - used.length;
  return (
    <>
      <ul className="flex flex-col gap-4 pt-3">
        {shown.map((car) => (
          <li key={`${car.brand}/${car.model}`} className="flex flex-col gap-1">
            <span className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 break-words">
                <b className="font-semibold">{nameIt(car)}</b>
                {markets ? (
                  <span className="text-admin-ink-muted"> {marketOf(car) ?? w.names.unknown}</span>
                ) : null}
              </span>
              <span className="shrink-0 tabular-nums">
                <b className="text-base font-semibold">{num(car.used)}</b>{" "}
                <Change car={car} percent={changeOf(car, cars, months)} />
              </span>
            </span>
            <Bar value={(100 * car.used) / most} />
            <span className="text-admin-ink-muted text-xs">
              {[
                car.seconds === null ? null : w.cars.average(car.seconds),
                car.colour && cars.days ? w.cars.colour(nameOf(car.colour, "model")) : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </li>
        ))}
      </ul>
      {rest.length > 0 || unused > 0 ? (
        <p className="text-admin-ink-muted pt-3">
          {[
            rest.length > 0
              ? w.cars.more(
                  rest.length,
                  rest.reduce((n, c) => n + c.used, 0),
                )
              : null,
            unused > 0 ? w.cars.none(unused) : null,
          ]
            .filter(Boolean)
            .join(" ")}
        </p>
      ) : null}
    </>
  );
}

/** A car's change in percent; null in a quiet month, or where only what it was can be said. */
const changeOf = (car: ReportCar, { days }: CarFigures, months: Months) =>
  car.used_before === null || days === undefined
    ? null
    : percentOf(car.used, car.used_before, months);

function Change({ car, percent }: { car: ReportCar; percent: number | null }) {
  if (car.used_before === null) return null;
  if (percent === null || percent === 0)
    return (
      <span className="text-admin-ink-muted text-xs">
        {percent === 0 ? w.cars.same : w.cars.was(car.used_before)}
      </span>
    );
  return (
    <span
      className={`text-xs font-semibold ${percent > 0 ? "text-admin-success" : "text-admin-error"}`}
    >
      {percent > 0 ? w.cars.up(percent) : w.cars.down(-percent)}
    </span>
  );
}

function Places({ cars }: { cars: CarFigures }) {
  const words = { other: w.names.elsewhere, unknown: w.names.unknown };
  const countries = named(cars.countries, countryName, words);
  const oneCountry = countries.filter((c) => !isRest(c)).length === 1;
  const cities = named(
    cars.cities,
    (city) => (oneCountry ? city.replace(/, [A-Z]{2}$/, "") : cityName(city)),
    words,
  )
    .filter((c) => !isRest(c))
    .slice(0, 4);
  return (
    <>
      <NameBars rows={countries} />
      {cities.length > 0 ? (
        <p className="text-admin-ink-muted pt-3 text-xs">
          {w.cities(cities.map((c) => `${c.name} (${num(c.n)})`).join(", "))}
        </p>
      ) : null}
    </>
  );
}

function Sites({ cars }: { cars: CarFigures }) {
  const words = { other: w.names.elsewhere, unknown: w.names.unknown };
  const devices = (["phone", "desktop", "tablet"] as const).map(
    (d) => [d, cars.devices?.[d] ?? 0] as const,
  );
  const total = devices.reduce((sum, [, n]) => sum + n, 0);
  return (
    <>
      <NameBars rows={named(cars.sites, (host) => host, words)} />
      {total > 0 ? (
        <p className="text-admin-ink-muted pt-3 text-xs">
          {devices
            .filter(([, n]) => n > 0)
            .map(([d, n]) => `${w.devices[d]} ${Math.round((100 * n) / total)}%`)
            .join(" · ")}
        </p>
      ) : null}
    </>
  );
}

function Drives({ cars, month }: { cars: CarFigures; month: string }) {
  if (cars.test_drives === 0)
    return (
      <p className="text-admin-ink-muted max-w-prose pt-2">{w.drives.none(monthName(month))}</p>
    );
  const all = cars.list ?? [];
  const [markets, nameIt] = [severalMarkets(all), carNames(all)];
  const rows = Object.fromEntries(
    all
      .filter((c) => c.test_drives > 0)
      .map((c) => [
        markets ? `${nameIt(c)}, ${marketOf(c) ?? w.names.unknown}` : nameIt(c),
        c.test_drives,
      ]),
  );
  return <NameBars rows={named(rows, (car) => car, w.names, CARS_SHOWN)} />;
}

function Tokens({ ngen: { left, used, period_to: until } }: { ngen: NgenFigures }) {
  if (left === null) return null;
  const of = left + (used ?? 0);
  return (
    <div className="flex flex-col gap-2 pt-3">
      <p>{w.ngen.left(left, of)}</p>
      <Bar value={of > 0 ? (100 * left) / of : 0} />
      <p className="text-admin-ink-muted text-xs">
        {[
          w.ngen.when,
          until ? w.ngen.until(DATE.format(new Date(`${until.slice(0, 10)}T00:00:00Z`))) : null,
        ]
          .filter(Boolean)
          .join(" ")}
      </p>
    </div>
  );
}
