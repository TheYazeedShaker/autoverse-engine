import { cookies } from "next/headers";
import Link from "next/link";
import { cache, Suspense } from "react";
import type { StaffMember } from "../../lib/auth/decide";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { dateIn } from "../../lib/overview/figures";
import { ALL_MARKETS, MARKET_COOKIE, readChoice } from "../../lib/shell/market-choice";
import { readMarkets } from "../../lib/shell/markets";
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
import { analyticsCopy as copy } from "./copy";
import { DailyChart } from "./daily-chart";
import { changeOf, daysOf, testDrivesOf, totalsOf } from "./figures";
import { FailedLine, Line, Panel } from "./parts";
import { PeriodPicker } from "./period-picker";
import { analyticsHref, MAX_HOUR_DAYS, type AnalyticsQuery } from "./query";
import {
  readCarNames,
  readHours,
  readLeadCounts,
  readTraffic,
  readUptime,
  readVisits,
} from "./read";
import { Speed } from "./speed";
import { nameOf, namesOf, rangeWords } from "./words";

// Analytics (A19b): how the configurators are used, across every brand or for one, from the
// configurator's own rollups. The period and the brand are in the address, so a view can be shared and
// works before any script runs. Nothing is read again until somebody asks.
//
// Of the approved design, what has no data stays out (D11): campaigns, compare sessions, the Arabic
// share, and leads against visits. The second tab, visits to
// the brochures and the showroom, is web/web-visits.tsx; page.tsx picks between them.

/** The official names, read once for each request. */
const carNames = cache(async () =>
  namesOf(await readCarNames(await serverClient(), await requestLogger())),
);

export function Analytics({ staff, query }: { staff: StaffMember; query: AnalyticsQuery }) {
  const here = address(query);
  return (
    <>
      <PeriodPicker query={query} />
      <div className="text-admin-ink-muted text-dense flex flex-wrap items-center gap-x-3">
        <p>
          <b className="text-admin-ink">{rangeWords(query)}</b> · {copy.utc}
        </p>
        {query.brand ? (
          <p className="flex items-center gap-x-3">
            <Suspense fallback={copy.onlyBrand(nameOf(query.brand, "brand"))}>
              <OnlyBrand brand={query.brand} />
            </Suspense>
            <Link
              href={analyticsHref(query, null)}
              prefetch={false}
              className="admin-link inline-flex min-h-11 items-center"
            >
              {copy.showAllBrands}
            </Link>
          </p>
        ) : null}
      </div>
      <Suspense>
        <MarketNote staff={staff} />
      </Suspense>
      <Suspense
        key={`visits ${here}`}
        fallback={
          <p
            role="status"
            className="admin-card border-admin-line text-admin-ink-muted text-dense rounded-lg border px-4 py-12 text-center"
          >
            {copy.loading}
          </p>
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
              <p role="status" className="text-admin-ink-muted px-4 py-3">
                {copy.loadingHours}
              </p>
            }
          >
            <WhenTheyCome query={query} />
          </Suspense>
        )}
      </Panel>
    </>
  );
}

async function OnlyBrand({ brand }: { brand: string }) {
  return copy.onlyBrand((await carNames()).brand(brand));
}

/** No figure has a market (D32), so a chosen market gets a line saying so. */
async function MarketNote({ staff }: { staff: StaffMember }) {
  const cookie = (await cookies()).get(MARKET_COOKIE)?.value;
  if (!cookie || cookie.endsWith(`.${ALL_MARKETS}`)) return null;
  const markets = await readMarkets(await serverClient(), await requestLogger());
  return readChoice(cookie, staff.userId, markets) === ALL_MARKETS ? null : (
    <p className="text-admin-ink-muted text-dense">{copy.everyMarket}</p>
  );
}

/** Five figures in a row, six with one more, and two rows with both. */
const COLUMNS = ["xl:grid-cols-5", "xl:grid-cols-6", "xl:grid-cols-4"] as const;

async function Visits({ staff, query }: { staff: StaffMember; query: AnalyticsQuery }) {
  const log = await requestLogger();
  const supabase = await serverClient();
  const at = new Date();
  const [data, uptime, leads, names] = await Promise.all([
    readVisits(supabase, query, log),
    readUptime(supabase, staff, query.brand, at, log),
    readLeadCounts(supabase, query, log),
    carNames(),
  ]);
  log("info", "analytics_read", {
    days: query.days,
    visits: data ? "ok" : "failed",
    uptime: uptime.state,
  });
  const uptimeCard = uptime.state === "hidden" ? null : <UptimeCard uptime={uptime} />;
  const ours = <Row extends { brand_id: string }>(rows: readonly Row[], brand = query.brand) =>
    brand ? rows.filter((r) => r.brand_id === brand) : rows;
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
  const before = ours(data.before);
  const totals = totalsOf(now);
  const { comparable, historyStart } = data;
  const today = dateIn("UTC", at);
  const days = (brand: string | null, from: string, to: string) =>
    data.days ? daysOf(ours(data.days, brand), from, to, historyStart, today) : null;
  const current = days(query.brand, query.from, query.to);
  const previous = days(query.brand, query.previousFrom, query.previousTo);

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
      {now.length === 0 ? (
        <p className="admin-card border-admin-line text-admin-ink-muted text-dense rounded-lg border px-4 py-4">
          {copy.nothing}
        </p>
      ) : (
        <>
          <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
            <Panel id="analytics-daily" title={copy.daily.title} note={copy.daily.legend}>
              {current && previous ? (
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
            now={now}
            before={before}
            comparable={comparable}
            query={query}
            names={names}
          />
          {query.brand ? null : (
            <GroupTable
              by="brand"
              now={now}
              before={before}
              comparable={comparable}
              query={query}
              names={names}
              days={(brand) => days(brand, query.from, query.to)?.map((d) => d.opens) ?? null}
            />
          )}
          <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
            <Where now={now} />
            <Devices now={now} />
          </div>
        </>
      )}
    </>
  );
}

const address = (query: AnalyticsQuery) => analyticsHref(query, query.brand);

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

async function WhenTheyCome({ query }: { query: AnalyticsQuery }) {
  const hours = await readHours(await serverClient(), query, await requestLogger());
  return hours ? <Hours hours={hours} /> : <FailedLine>{copy.hours.failed}</FailedLine>;
}
