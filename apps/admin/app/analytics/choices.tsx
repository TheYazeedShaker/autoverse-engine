import { AreaSkeleton } from "../../components/shell/area-skeleton";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Suspense, type ReactNode } from "react";
import { z } from "zod";
import { AUTH_TIMEOUT_MS } from "../../lib/auth/config";
import type { StaffMember } from "../../lib/auth/decide";
import { requestLogger, serverClient } from "../../lib/auth/server";
import type { Logger } from "../../lib/log";
import { rowsOf } from "../../lib/overview/read";
import { choicesOf, type Choice } from "./choices-model";
import { analyticsCopy } from "./copy";
import type { TotalsRow } from "./figures";
import { Bars, Panel } from "./parts";
import { MAX_HOUR_DAYS, type AnalyticsQuery } from "./query";
import { analyticsView, hourCalls, type HourCall } from "./view";
import { num } from "./words";

// What visitors chose: the colours and trims they changed to, from the daily figures, and for one car the
// interiors they opened, from the raw events (public.admin_analytics_interiors: one car, 93 days at most).

const c = analyticsCopy.choices;
const SHOWN = 8;

const Interiors = z.array(
  z.object({ interior: z.string().nullable(), opens: z.number().int().nonnegative() }),
);
type InteriorRow = z.output<typeof Interiors>[number];

/** Of each market's own configurator, together; "missing": the database has no such read. */
async function readInteriors(
  supabase: SupabaseClient,
  query: AnalyticsQuery,
  calls: readonly HourCall[],
  log: Logger,
): Promise<InteriorRow[] | "missing" | null> {
  const answers = await Promise.all(
    calls.map(({ brand, model }) =>
      rowsOf<InteriorRow[], "missing">(
        "interiors",
        Interiors,
        log,
        async () =>
          await supabase
            .rpc("admin_analytics_interiors", {
              p_from: query.from,
              p_to: query.to,
              p_brand: brand,
              p_model: model,
            })
            .retry(false)
            .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
        "missing",
        "analytics",
      ),
    ),
  );
  if (answers.includes("missing")) return "missing";
  if (answers.includes(null)) return null;
  return answers.flatMap((a) => (a === "missing" || a === null ? [] : a));
}

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <h3 className="text-admin-ink-muted text-xs font-semibold">{title}</h3>
      {children}
    </div>
  );
}
const Quiet = ({ children }: { children: string }) => (
  <p className="text-admin-ink-muted">{children}</p>
);

function List({ rows, none }: { rows: readonly Choice[]; none: string }) {
  if (rows.length === 0) return <Quiet>{none}</Quiet>;
  const rest = rows.slice(SHOWN);
  return (
    <>
      <Bars
        rows={rows.slice(0, SHOWN).map((r) => ({
          key: r.name,
          name: r.name,
          figure: `${num(r.count)} · ${r.share}%`,
          bar: r.share,
        }))}
      />
      {rest.length > 0 ? (
        <p className="text-admin-ink-muted text-xs">
          {c.more(rest.length, num(rest.reduce((n, r) => n + r.count, 0)))}
        </p>
      ) : null}
    </>
  );
}

export function Choices({
  now,
  staff,
  query,
}: {
  now: readonly TotalsRow[];
  staff: StaffMember;
  query: AnalyticsQuery;
}) {
  return (
    <Panel id="analytics-choices" title={c.title} help={c.help}>
      <div className="grid grid-cols-1 gap-x-6 gap-y-5 px-4 py-3 md:grid-cols-3">
        <Column title={c.colours}>
          <List rows={choicesOf(now.map((r) => r.colours ?? {}))} none={c.noColour} />
        </Column>
        <Column title={c.trims}>
          <List rows={choicesOf(now.map((r) => r.trims ?? {}))} none={c.noTrim} />
        </Column>
        <Suspense
          fallback={
            <Column title={c.interiors}>
              <AreaSkeleton area="analytics" label={c.loading} parts={["line", "line"]} />
            </Column>
          }
        >
          <InteriorsOpened staff={staff} query={query} />
        </Suspense>
      </div>
    </Panel>
  );
}

async function InteriorsOpened({ staff, query }: { staff: StaffMember; query: AnalyticsQuery }) {
  const { scope, sides, names } = await analyticsView(staff, query);
  if (!scope.cars)
    return (
      <Column title={c.interiors}>
        <Quiet>{c.oneCar}</Quiet>
      </Column>
    );
  if (query.days > MAX_HOUR_DAYS)
    return (
      <Column title={c.interiors}>
        <Quiet>{c.tooLong}</Quiet>
      </Column>
    );
  const calls = hourCalls(scope, sides, names.known) ?? [];
  const rows = await readInteriors(await serverClient(), query, calls, await requestLogger());
  if (rows === "missing") return null;
  return (
    <Column title={c.interiors}>
      {rows === null ? (
        <p role="status" className="text-admin-error">
          {c.failed}
        </p>
      ) : (
        <List
          rows={choicesOf(rows.map((r) => ({ [r.interior ?? ""]: r.opens })))}
          none={c.noInterior}
        />
      )}
    </Column>
  );
}
