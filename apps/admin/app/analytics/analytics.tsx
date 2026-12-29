import { Button, TextField } from "@autoverse/ui";
import { cookies } from "next/headers";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { RefreshButton } from "../../components/overview/refresh-button";
import type { StaffMember } from "../../lib/auth/decide";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { dateIn } from "../../lib/overview/figures";
import { ALL_MARKETS, MARKET_COOKIE, readChoice } from "../../lib/shell/market-choice";
import { readMarkets } from "../../lib/shell/markets";
import { DaysTable, Devices, Funnel, GroupTable, Hours, Kpis, UptimeCard, Where } from "./cards";
import { analyticsCopy as copy } from "./copy";
import { DailyChart } from "./daily-chart";
import { daysOf, totalsOf } from "./figures";
import { FailedLine, Line, Opener, Panel } from "./parts";
import { analyticsHref, MAX_HOUR_DAYS, PERIODS, type AnalyticsQuery } from "./query";
import { readHours, readUptime, readVisits } from "./read";
import { nameOf, rangeWords } from "./words";

// Analytics (A19b): how the configurators are used, across every brand or for one, from the
// configurator's own rollups. The period and the brand are in the address, so a view can be shared and
// works before any script runs. Nothing is read again until somebody asks.
//
// Of the approved design, what has no data stays out (D11): campaigns, compare sessions, the Arabic
// share, and leads against visits. Its second tab, Web analytics, has no approved design yet; when it
// comes, this file becomes the first tab's content and page.tsx picks between them.

const PILL = [
  "border-admin-line-strong text-dense inline-flex min-h-11 items-center rounded-full border px-3",
  "focus-visible:outline-admin-focus focus-visible:outline-2 focus-visible:outline-offset-2",
].join(" ");

export function Analytics({ staff, query }: { staff: StaffMember; query: AnalyticsQuery }) {
  const said = { dates: copy.badDates, range: copy.badRange, brand: copy.badBrand };
  const here = address(query);
  return (
    <>
      <div className="flex flex-wrap items-start gap-2">
        <nav aria-label={copy.periodLabel} className="flex flex-wrap gap-2">
          {PERIODS.map((key) => (
            <Link
              key={key}
              href={analyticsHref({ ...query, key }, query.brand)}
              prefetch={false}
              aria-current={key === query.key ? "true" : undefined}
              className={`${PILL} ${key === query.key ? "bg-admin-ink text-admin-panel font-semibold" : "text-admin-ink-muted hover:text-admin-ink"}`}
            >
              {copy.periods[key]}
            </Link>
          ))}
        </nav>
        <div className="ms-auto">
          <RefreshButton />
        </div>
      </div>
      <details className="group" open={query.key === "custom" || undefined} key={`dates ${here}`}>
        <summary className="text-admin-ink-muted hover:text-admin-ink focus-visible:outline-admin-focus text-dense inline-flex min-h-11 cursor-pointer items-center rounded-sm font-semibold focus-visible:outline-2">
          <Opener>{copy.custom}</Opener>
        </summary>
        <Form
          action="/analytics"
          aria-label={copy.custom}
          className="admin-card border-admin-line mt-2 flex flex-wrap items-end gap-3 rounded-lg border px-4 py-4"
        >
          <TextField
            className="max-sm:w-full"
            label={copy.from}
            type="date"
            name="from"
            defaultValue={query.from}
            required
          />
          <TextField
            className="max-sm:w-full"
            label={copy.to}
            type="date"
            name="to"
            defaultValue={query.to}
            required
          />
          {query.brand ? <input type="hidden" name="brand" value={query.brand} /> : null}
          <Button type="submit" className="h-12">
            {copy.show}
          </Button>
        </Form>
      </details>
      {query.problems.length > 0 ? (
        <p role="status" className="text-admin-warning text-dense">
          {query.problems.map((p) => said[p]).join(" ")}
        </p>
      ) : null}
      <div className="text-admin-ink-muted text-dense flex flex-wrap items-center gap-x-3">
        <p>
          <b className="text-admin-ink">{rangeWords(query)}</b> · {copy.utc}
        </p>
        {query.brand ? (
          <p className="flex items-center gap-x-3">
            {copy.onlyBrand(nameOf(query.brand, "brand"))}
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

/** No figure has a market (D32), so a chosen market gets a line saying so. */
async function MarketNote({ staff }: { staff: StaffMember }) {
  const cookie = (await cookies()).get(MARKET_COOKIE)?.value;
  if (!cookie || cookie.endsWith(`.${ALL_MARKETS}`)) return null;
  const markets = await readMarkets(await serverClient(), await requestLogger());
  return readChoice(cookie, staff.userId, markets) === ALL_MARKETS ? null : (
    <p className="text-admin-ink-muted text-dense">{copy.everyMarket}</p>
  );
}

async function Visits({ staff, query }: { staff: StaffMember; query: AnalyticsQuery }) {
  const log = await requestLogger();
  const supabase = await serverClient();
  const at = new Date();
  const [data, uptime] = await Promise.all([
    readVisits(supabase, query, log),
    readUptime(supabase, staff, query.brand, at, log),
  ]);
  log("info", "analytics_read", {
    days: query.days,
    visits: data ? "ok" : "failed",
    uptime: uptime.state,
  });
  const uptimeCard = uptime.state === "hidden" ? null : <UptimeCard uptime={uptime} />;
  if (!data) {
    return (
      <>
        <p
          role="alert"
          className="admin-card border-admin-line text-admin-error text-dense rounded-lg border px-4 py-4"
        >
          {copy.failed}
        </p>
        {uptimeCard ? (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">{uptimeCard}</div>
        ) : null}
      </>
    );
  }

  const ours = <Row extends { brand_id: string }>(rows: readonly Row[], brand = query.brand) =>
    brand ? rows.filter((r) => r.brand_id === brand) : rows;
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
        className={`grid grid-cols-2 gap-3 md:grid-cols-3 ${uptimeCard && now.length > 0 ? "xl:grid-cols-6" : "xl:grid-cols-5"}`}
      >
        {now.length > 0 ? (
          <Kpis now={totals} before={totalsOf(before)} query={query} comparable={comparable} />
        ) : null}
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
          <GroupTable by="model" now={now} before={before} comparable={comparable} query={query} />
          {query.brand ? null : (
            <GroupTable
              by="brand"
              now={now}
              before={before}
              comparable={comparable}
              query={query}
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

async function WhenTheyCome({ query }: { query: AnalyticsQuery }) {
  const hours = await readHours(await serverClient(), query, await requestLogger());
  return hours ? <Hours hours={hours} /> : <FailedLine>{copy.hours.failed}</FailedLine>;
}
