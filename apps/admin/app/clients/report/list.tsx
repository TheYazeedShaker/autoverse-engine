import { Suspense } from "react";
import Link from "../../../components/link";
import { Failure } from "../../../components/read-failure";
import { Rows } from "../../../components/record-parts";
import { AreaSkeleton } from "../../../components/shell/area-skeleton";
import { requestLogger, serverClient } from "../../../lib/auth/server";
import { dateIn } from "../../../lib/overview/figures";
import { Line, Panel } from "../../analytics/parts";
import { Badge } from "../../leads/badge";
import { reportCopy as copy } from "./copy";
import { monthYear, pickMonth } from "./month";
import { readReports } from "./read";
import { MonthNav } from "./tab";
import { reportHref, reportsHref, standingOf } from "./view";

// Every client that gets a monthly report, and where each stands for a month: what waits for us first.

export function Reports({ month }: { month: unknown }) {
  return (
    <Suspense
      key={String(month)}
      fallback={<AreaSkeleton area="clients" label={copy.loading} parts={["line", "table"]} />}
    >
      <List month={month} />
    </Suspense>
  );
}

async function List({ month: asked }: { month: unknown }) {
  const today = dateIn("Africa/Cairo", new Date());
  const at = pickMonth(asked, today);
  const over = at.month < today.slice(0, 7);
  const read = await readReports(await serverClient(), at.month, await requestLogger());
  const k = copy.columns;
  const muted = "text-admin-ink-muted text-dense";
  if (read.kind !== "ok")
    return <Failure kind={read.kind} words={copy.failures} retry={reportsHref(at.month)} />;
  const rows = read.data
    .map((r) => ({ ...r, standing: standingOf(r, over) }))
    .sort(
      (a, b) =>
        Number(b.standing.waits) - Number(a.standing.waits) || a.name.localeCompare(b.name, "en"),
    );
  const left = rows.filter((r) => r.standing.waits).length;
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3">
        <Link
          href="/clients"
          className="text-admin-ink-muted hover:text-admin-ink focus-visible:outline-admin-focus flex min-h-11 items-center rounded-sm text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {copy.back}
        </Link>
        <h2 className="text-lg font-semibold">{copy.title}</h2>
      </div>
      <p className={muted}>{copy.about}</p>
      <MonthNav at={at} href={reportsHref} />
      <Panel
        id="reports"
        title={monthYear(at.month)}
        note={
          rows.length === 0
            ? ""
            : over
              ? copy.toSend(left, rows.length)
              : copy.running(monthYear(at.month))
        }
      >
        {rows.length === 0 ? (
          <Line>{copy.empty}</Line>
        ) : (
          <Rows
            caption={copy.title}
            columns={[
              { header: k.client },
              { header: k.plan },
              { header: k.state },
              { header: k.note },
              { header: k.address },
            ]}
            rows={rows.map((r) => ({
              key: r.org_id,
              cells: [
                <Link
                  key="open"
                  href={reportHref(r.org_id, at.month)}
                  className="admin-link inline-flex min-h-11 min-w-11 items-center break-words"
                >
                  {r.name}
                </Link>,
                r.plan_name ?? "",
                <Badge key="state" tone={r.standing.tone}>
                  {r.standing.label}
                </Badge>,
                r.has_note ? copy.yes : copy.no,
                r.has_address ? copy.yes : copy.addressNo,
              ],
            }))}
          />
        )}
      </Panel>
    </>
  );
}
