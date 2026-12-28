import { cookies } from "next/headers";
import { Suspense } from "react";
import type { StaffMember } from "../../lib/auth/decide";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { overviewCards } from "../../lib/overview/cards";
import { overviewCopy } from "../../lib/overview/copy";
import { readOverview } from "../../lib/overview/figures";
import { ALL_MARKETS, MARKET_COOKIE, readChoice } from "../../lib/shell/market-choice";
import { readMarkets } from "../../lib/shell/markets";
import { KpiRow, KpiRowLoading } from "./kpi-row";
import { RefreshButton } from "./refresh-button";

// The Overview (A6, Summary): the approved design's KPI cards with Nmesis's figures. The design's
// Alerts and Recent activity need reads the database doesn't offer the admin yet (ops.alerts has none,
// and app_auth.read_audit_log isn't exposed), and Pipeline and Approvals have no data (D11), so none of
// the four is here: a section appears only once it has its data.
//
// The market switcher stays (D32), but no figure has a market, so a chosen market gets a line saying
// the figures cover every one.

const loadedAt = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Cairo",
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

export function Overview({ staff }: { staff: StaffMember }) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-admin-ink-muted text-xs">
          {overviewCopy.loadedAt(loadedAt.format(new Date()))}
        </p>
        <RefreshButton />
      </div>
      <Suspense fallback={<KpiRowLoading />}>
        <Figures staff={staff} />
      </Suspense>
    </>
  );
}

async function Figures({ staff }: { staff: StaffMember }) {
  const log = await requestLogger();
  const supabase = await serverClient();
  const cookie = (await cookies()).get(MARKET_COOKIE)?.value;
  const [figures, markets] = await Promise.all([
    readOverview(supabase, staff, log),
    // The shell checks the choice against the markets; the same check here, only when there is one.
    cookie && !cookie.endsWith(`.${ALL_MARKETS}`) ? readMarkets(supabase, log) : null,
  ]);
  const cards = overviewCards(figures);
  const oneMarket = readChoice(cookie, staff.userId, markets) !== ALL_MARKETS;
  return (
    <>
      {oneMarket && cards.length > 0 ? (
        <p className="text-admin-ink-muted text-dense">{overviewCopy.everyMarket}</p>
      ) : null}
      <KpiRow cards={cards} />
    </>
  );
}
