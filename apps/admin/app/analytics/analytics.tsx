import { AreaSkeleton } from "../../components/shell/area-skeleton";
import { Suspense } from "react";
import type { StaffMember } from "../../lib/auth/decide";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { dateIn } from "../../lib/overview/figures";
import { About } from "./about";
import {
  DaysTable,
  Devices,
  Funnel,
  GroupTable,
  Hours,
  Kpis,
  TestDrivesCard,
  UptimeCard,
  Where,
} from "./cards";
import { Choices } from "./choices";
import { leftOutWords } from "../../lib/cars/directory";
import { analyticsCopy as copy } from "./copy";
import { DailyChart } from "./daily-chart";
import { changeOf, daysOf, testDrivesOf, totalsOf } from "./figures";
import { FailedLine, Line, Panel } from "./parts";
import { PeriodPicker } from "./period-picker";
import { analyticsHref, MAX_HOUR_DAYS, type AnalyticsQuery } from "./query";
import {
  readCarDays,
  readHours,
  readLeadCounts,
  readTraffic,
  readUptime,
  readVisits,
} from "./read";
import { Speed } from "./speed";
import { analyticsView, dayCalls, hourCalls } from "./view";
import { rangeWords } from "./words";

// Analytics (A19b): how the configurators are used, across every brand or for one, from the
// configurator's own rollups. The period and the brand are in the address, so a view can be shared and
// works before any script runs. Nothing is read again until somebody asks.
//
// Of the approved design, what has no data stays out (D11): campaigns, compare sessions, the Arabic
// share, and leads against visits. The second tab, visits to
// the brochures and the showroom, is web/web-visits.tsx; page.tsx picks between them.

export function Analytics({ staff, query }: { staff: StaffMember; query: AnalyticsQuery }) {
  const here = address(query);
  return (
    <>
      <PeriodPicker query={query} />
      <div className="text-admin-ink-muted text-dense flex flex-wrap items-center gap-x-3">
        <p>
          <b className="text-admin-ink">{rangeWords(query)}</b> · {copy.utc}
        </p>
        <Suspense>
          <WhatItIsAbout staff={staff} query={query} />
        </Suspense>
      </div>
      <Suspense
        key={`visits ${here}`}
        fallback={
          <AreaSkeleton area="analytics" label={copy.loading} parts={["figures", "panels"]} />
        }
      >
        <Visits staff={staff} query={query} />
      </Suspense>
      <Suspense key={`speed ${here}`}>
        <PageSpeed staff={staff} query={query} />
      </Suspense>
      <Panel id="analytics-hours" title={copy.hours.title} note={copy.hours.zone}>
        {query.days > MAX_HOUR_DAYS ? (
          <Line>{copy.hours.tooLong}</Line>
        ) : (
          <Suspense
            key={`hours ${here}`}
            fallback={
              <div className="px-4 py-4">
                <AreaSkeleton area="analytics" label={copy.loadingHours} parts={["line"]} />
              </div>
            }
          >
            <WhenTheyCome staff={staff} query={query} />
          </Suspense>
        )}
      </Panel>
    </>
  );
}

async function WhatItIsAbout({ staff, query }: { staff: StaffMember; query: AnalyticsQuery }) {
  return <About view={await analyticsView(staff, query)} query={query} />;
}

/** Five figures in a row, six with one more, and two rows with both. */
const COLUMNS = ["xl:grid-cols-5", "xl:grid-cols-6", "xl:grid-cols-4"] as const;

async function Visits({ staff, query }: { staff: StaffMember; query: AnalyticsQuery }) {
  const log = await requestLogger();
  const supabase = await serverClient();
  const at = new Date();
  // Which cars the page is about is a question of its own; what doesn't depend on it doesn't wait for it.
  const about = analyticsView(staff, query);
  const [{ scope, directory, names }, data, carDays, uptime, leads] = await Promise.all([
    about,
    readVisits(supabase, query, log),
    about.then((v) => readCarDays(supabase, query, dayCalls(v.scope, v.sides), log)),
    about.then(({ scope: s }) =>
      readUptime(supabase, staff, (b, m) => s.has(b, m) || s.shared(b, m), at, log),
    ),
    readLeadCounts(supabase, query, log),
  ]);
  log("info", "analytics_read", {
    days: query.days,
    visits: data ? "ok" : "failed",
    uptime: uptime.state,
  });
  const uptimeCard = uptime.state === "hidden" ? null : <UptimeCard uptime={uptime} />;
  const ours = <Row extends { brand_id: string; model_id: string }>(rows: readonly Row[]) =>
    rows.filter((r) => scope.has(r.brand_id, r.model_id));
  const requests = leads && leads !== "missing" ? testDrivesOf(ours(leads.now)) : null;
  const testDrives =
    leads === "missing" ? null : (
      <TestDrivesCard
        count={requests}
        change={
          leads && data
            ? changeOf(requests, testDrivesOf(ours(leads.before)), data.comparable)
            : null
        }
        days={query.days}
      />
    );
  if (!data) {
    return (
      <>
        <p
          role="alert"
          className="admin-card border-admin-line text-admin-error text-dense rounded-lg border px-4 py-4"
        >
          {copy.failed}
        </p>
        {uptimeCard || testDrives ? (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            {testDrives}
            {uptimeCard}
          </div>
        ) : null}
      </>
    );
  }

  const now = ours(data.now);
  // Named beside the totals, unless the page is about that car: then these are its figures.
  const apart = (rows: typeof data.now) =>
    scope.cars ? [] : rows.filter((r) => scope.shared(r.brand_id, r.model_id));
  const beside = apart(data.now).filter((r) => r.opens > 0);
  const left = beside.length > 0 && {
    cars: beside.length,
    visits: beside.reduce((n, r) => n + r.used, 0),
  };
  const before = ours(data.before);
  const totals = totalsOf(now);
  const { comparable, historyStart } = data;
  const today = dateIn("UTC", at);
  // A brand only partly in what was chosen: its days come car by car, where the database keeps them so.
  const split = [...new Set(data.now.concat(data.before).map((r) => r.brand_id))].filter(
    (b) => scope.brand(b) === "some",
  );
  const byBrandOnly = carDays === "missing" && (scope.cars !== null || split.length > 0);
  const ownDays =
    data.days && carDays && carDays !== "missing"
      ? [...data.days.filter((r) => scope.brand(r.brand_id) === "all"), ...ours(carDays)]
      : data.days && carDays === "missing"
        ? data.days.filter((r) => scope.brand(r.brand_id) === "all")
        : null;
  const days = (from: string, to: string, brand?: string) =>
    ownDays
      ? daysOf(
          ownDays.filter((r) => brand === undefined || directory.brandParam(r.brand_id) === brand),
          from,
          to,
          historyStart,
          today,
        )
      : null;
  const current = days(query.from, query.to);
  const previous = days(query.previousFrom, query.previousTo);
  const noMarket = scope.market
    ? data.now.filter(
        (r) =>
          r.opens > 0 &&
          scope.marketsOf(r.brand_id, r.model_id).length === 0 &&
          (!scope.brands || scope.brands.has(r.brand_id)),
      ).length
    : 0;

  return (
    <>
      <section
        aria-label={copy.figures}
        className={`grid grid-cols-2 gap-3 md:grid-cols-3 ${now.length > 0 ? COLUMNS[Number(uptimeCard !== null) + Number(testDrives !== null)] : COLUMNS[0]}`}
      >
        {now.length > 0 ? (
          <Kpis now={totals} before={totalsOf(before)} query={query} comparable={comparable} />
        ) : null}
        {testDrives}
        {uptimeCard}
      </section>
      {noMarket > 0 ? (
        <p className="text-admin-ink-muted text-dense">{copy.noMarket(noMarket)}</p>
      ) : null}
      {left ? <p className="text-admin-ink-muted text-dense">{leftOutWords(left)}</p> : null}
      {now.length === 0 && beside.length === 0 ? (
        <p className="admin-card border-admin-line text-admin-ink-muted text-dense rounded-lg border px-4 py-4">
          {copy.nothing}
        </p>
      ) : (
        <>
          <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
            <Panel id="analytics-daily" title={copy.daily.title} note={copy.daily.legend}>
              {byBrandOnly ? (
                <Line>
                  {scope.cars
                    ? copy.daily.byBrand
                    : copy.daily.mixed(split.map((b) => names.brand(b)).join(", "))}
                </Line>
              ) : current && previous ? (
                <>
                  <DailyChart
                    key={address(query)}
                    days={current}
                    before={previous}
                    range={rangeWords(query)}
                  />
                  <DaysTable days={current} before={previous} />
                </>
              ) : (
                <FailedLine>{copy.daily.failed}</FailedLine>
              )}
            </Panel>
            <Funnel now={totals} query={query} />
          </div>
          <GroupTable
            by="model"
            now={[...now, ...beside]}
            before={[...before, ...apart(data.before)]}
            notCounted={scope.cars ? undefined : scope.shared}
            comparable={comparable}
            query={query}
            names={names}
            directory={directory}
          />
          {scope.brands || scope.cars ? null : (
            <GroupTable
              by="brand"
              now={now}
              before={before}
              comparable={comparable}
              query={query}
              names={names}
              directory={directory}
              days={(brand) =>
                byBrandOnly && split.some((b) => directory.brandParam(b) === brand)
                  ? null
                  : (days(query.from, query.to, brand)?.map((d) => d.used) ?? null)
              }
            />
          )}
          <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
            <Where now={now} />
            <Devices now={now} />
          </div>
          <Choices now={now} staff={staff} query={query} />
        </>
      )}
    </>
  );
}

const address = (query: AnalyticsQuery) => analyticsHref(query, query);

/** Not there at all for somebody without the system area, or while the database can't give it. */
async function PageSpeed({ staff, query }: { staff: StaffMember; query: AnalyticsQuery }) {
  const traffic = await readTraffic(await serverClient(), staff, query, await requestLogger());
  if (traffic.state === "hidden") return null;
  return (
    <Panel
      id="analytics-speed"
      title={copy.speed.title}
      help={copy.speed.help}
      note={copy.speed.note}
    >
      {traffic.state === "ok" ? (
        <Speed rows={traffic.data} query={query} />
      ) : (
        <FailedLine>{copy.speed.failed}</FailedLine>
      )}
    </Panel>
  );
}

async function WhenTheyCome({ staff, query }: { staff: StaffMember; query: AnalyticsQuery }) {
  const { scope, sides, names } = await analyticsView(staff, query);
  const calls = hourCalls(scope, sides, names.known);
  if (!calls) return <Line>{copy.hours.tooMany}</Line>;
  const hours = await readHours(await serverClient(), query, calls, await requestLogger());
  return hours ? <Hours hours={hours} /> : <FailedLine>{copy.hours.failed}</FailedLine>;
}
