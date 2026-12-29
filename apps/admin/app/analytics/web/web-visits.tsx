import { KpiCard } from "@autoverse/ui";
import { Suspense } from "react";
import { requestLogger } from "../../../lib/auth/server";
import type { Change } from "../figures";
import { Bars, CELL, HEAD, Line, NUMBER, Panel } from "../parts";
import { analyticsHref, type AnalyticsQuery } from "../query";
import { changeWords, countryName, num, percent, shortChange, trendInk } from "../words";
import { ShowAll } from "../show-all";
import { readWebVisits } from "./cached";
import { webCopy as copy } from "./copy";
import { audienceOf, buttonsOf, pagesOf, sectionsOf, type Kind, type PageFigures } from "./figures";
import type { WebRows } from "./posthog";
import { RECORDED_FROM, windowOf } from "./window";

// Visits to the brochures and the showroom site, from PostHog, in the approved Analytics design's cards.

const PANEL = "admin-card border-admin-line text-dense rounded-lg border px-4 py-4";
const readTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Cairo",
  hour: "2-digit",
  minute: "2-digit",
});

export function WebVisits({ query }: { query: AnalyticsQuery }) {
  if (query.to < RECORDED_FROM)
    return <p className={`${PANEL} text-admin-ink-muted`}>{copy.notRecorded}</p>;
  return (
    <Suspense
      key={`web ${analyticsHref(query, null)}`}
      fallback={
        <p role="status" className={`${PANEL} text-admin-ink-muted py-12 text-center`}>
          {copy.loading}
        </p>
      }
    >
      <Loaded query={query} />
    </Suspense>
  );
}

async function Loaded({ query }: { query: AnalyticsQuery }) {
  const answer = await readWebVisits(windowOf(query), await requestLogger());
  if (answer === "not_connected")
    return <p className={`${PANEL} text-admin-ink-muted`}>{copy.notConnected}</p>;
  if (!answer) {
    return (
      <p role="alert" className={`${PANEL} text-admin-error`}>
        {copy.failed}
      </p>
    );
  }
  return (
    <>
      <div className="text-admin-ink-muted text-dense flex flex-col gap-1">
        <p>{copy.cairo(readTime.format(new Date(answer.readAt)))}</p>
        <p>{copy.ourVisits}</p>
        {query.from < RECORDED_FROM ? <p>{copy.partly}</p> : null}
      </div>
      <Figures rows={answer.rows} query={query} />
    </>
  );
}

export function Figures({ rows, query }: { rows: WebRows; query: AnalyticsQuery }) {
  const comparable = query.previousFrom >= RECORDED_FROM;
  const brochures = pagesOf("brochure", rows.admin_page_visits, comparable);
  const showroom = pagesOf("showroom", rows.admin_page_visits, comparable);
  if (brochures.now.visits + showroom.now.visits === 0)
    return <p className={`${PANEL} text-admin-ink-muted`}>{copy.nothing}</p>;
  const card = (key: keyof typeof copy.kpis, value: number, change: Change) => (
    <KpiCard
      label={copy.kpis[key]}
      value={num(value)}
      meta={changeWords(change, query.days) ?? undefined}
      tone={change?.kind === "up" ? "success" : change?.kind === "down" ? "error" : "neutral"}
      help={{
        label: `About ${copy.kpis[key].toLowerCase()}`,
        text: key.endsWith("Visitors") ? copy.help.visitors : copy.help.visits,
      }}
    />
  );
  return (
    <>
      <section aria-label={copy.figures} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {card("brochureVisits", brochures.now.visits, brochures.visitsChange)}
        {card("brochureVisitors", brochures.now.visitors, brochures.visitorsChange)}
        {card("showroomVisits", showroom.now.visits, showroom.visitsChange)}
        {card("showroomVisitors", showroom.now.visitors, showroom.visitorsChange)}
      </section>
      <Pages kind="brochure" data={brochures} />
      <Pages kind="showroom" data={showroom} />
      <Sections rows={rows} brochures={brochures.now.visits} showroom={showroom.now.visits} />
      <Buttons rows={buttonsOf(rows.admin_page_buttons, comparable)} />
      <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
        <Audience what="device" rows={rows.admin_page_audience} />
        <Audience what="country" rows={rows.admin_page_audience} />
      </div>
    </>
  );
}

function Pages({ kind, data }: { kind: Kind; data: ReturnType<typeof pagesOf> }) {
  const id = `web-${kind}`;
  const side = "max-md:hidden";
  const heads: [string, string][] = [
    [copy.page, "text-start"],
    [copy.visits, "text-end"],
    [copy.visitors, "text-end max-md:pe-4"],
    [copy.configurator, `text-end ${side}`],
    [copy.gallery, `text-end ${side}`],
    [copy.buttons, `text-end ${side}`],
    [copy.trend, `text-end ${side}`],
  ];
  const cells = (p: Omit<PageFigures, "key" | "name" | "detail">) => (
    <>
      <td className={`${CELL} ${NUMBER}`}>{num(p.visits)}</td>
      <td className={`${CELL} ${NUMBER} max-md:pe-4`}>{num(p.visitors)}</td>
      {[p.configurator, p.gallery, p.buttons].map((n, i) => (
        <td key={i} className={`${CELL} ${NUMBER} ${side}`}>
          {num(n)}
        </td>
      ))}
      <td className={`${CELL} ${NUMBER} ${side} whitespace-nowrap ${trendInk(p.change)}`}>
        {shortChange(p.change)}
      </td>
    </>
  );
  // On a phone the columns that don't fit are a line of words under the page's name.
  const small = (p: Pick<PageFigures, "configurator" | "gallery" | "buttons">) => (
    <span className="text-admin-ink-muted block text-xs font-normal md:hidden">
      {`${copy.configurator} ${num(p.configurator)} · ${copy.gallery} ${num(p.gallery)} · ${copy.buttons} ${num(p.buttons)}`}
    </span>
  );
  const rows = data.pages.map((p) => (
    <tr key={p.key} className="border-admin-line border-t">
      <th scope="row" className={`${CELL} text-start font-semibold break-words`}>
        {p.name}
        {p.detail ? (
          <span className="text-admin-ink-muted text-xs font-normal"> · {p.detail}</span>
        ) : null}
        {small(p)}
      </th>
      {cells(p)}
    </tr>
  ));
  return (
    <Panel id={id} title={copy.tables[kind]} help={copy.tableHelp}>
      {rows.length === 0 ? (
        <Line>{copy.nothing}</Line>
      ) : (
        <table aria-labelledby={id} className="w-full border-collapse">
          <thead>
            <tr>
              {heads.map(([label, className]) => (
                <th key={label} scope="col" className={`${HEAD} ${className}`}>
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows}
            <tr className="border-admin-line-strong border-t">
              <th scope="row" className={`${CELL} text-start font-semibold`}>
                {copy.all}
                {small(data.now)}
              </th>
              {cells({ ...data.now, change: data.visitsChange })}
            </tr>
          </tbody>
        </table>
      )}
    </Panel>
  );
}

function Sections({
  rows,
  brochures,
  showroom,
}: {
  rows: WebRows;
  brochures: number;
  showroom: number;
}) {
  const list = (kind: Kind, visits: number) => {
    const all = sectionsOf(kind, rows.admin_page_sections, visits).slice(0, 12);
    return (
      <div className="flex min-w-0 flex-col gap-2">
        <h3 className="text-admin-ink-muted text-xs font-semibold">{copy.tables[kind]}</h3>
        {all.length === 0 ? (
          <p className="text-admin-ink-muted">{copy.sections.none}</p>
        ) : (
          <Bars
            rows={all.map((s) => ({
              key: s.name,
              name: s.name,
              figure: `${num(s.visits)} · ${percent(s.share)}`,
              bar: s.share ?? 0,
            }))}
          />
        )}
      </div>
    );
  };
  return (
    <Panel id="web-sections" title={copy.sections.title} help={copy.sections.help}>
      <div className="grid grid-cols-1 gap-x-8 gap-y-4 px-4 py-3 sm:grid-cols-2">
        {list("brochure", brochures)}
        {list("showroom", showroom)}
      </div>
    </Panel>
  );
}

const BUTTONS_SHOWN = 10;

function Buttons({ rows }: { rows: ReturnType<typeof buttonsOf> }) {
  const drawn = rows.map((b) => (
    <tr key={b.key} className="border-admin-line border-t">
      <th scope="row" className={`${CELL} text-start font-semibold break-words`}>
        {b.label}
        <span className="text-admin-ink-muted block text-xs font-normal break-all md:hidden">
          {b.to}
        </span>
      </th>
      <td className={`${CELL} text-admin-ink-muted break-all max-md:hidden`}>{b.to}</td>
      <td className={`${CELL} ${NUMBER} max-md:pe-4`}>{num(b.now)}</td>
      <td className={`${CELL} ${NUMBER} whitespace-nowrap max-md:hidden ${trendInk(b.change)}`}>
        {shortChange(b.change)}
      </td>
    </tr>
  ));
  return (
    <Panel id="web-buttons" title={copy.clicks.title}>
      {rows.length === 0 ? (
        <Line>{copy.clicks.none}</Line>
      ) : (
        <table aria-labelledby="web-buttons" className="w-full border-collapse">
          <thead>
            <tr>
              <th scope="col" className={`${HEAD} text-start`}>
                {copy.clicks.button}
              </th>
              <th scope="col" className={`${HEAD} text-start max-md:hidden`}>
                {copy.clicks.leads}
              </th>
              <th scope="col" className={`${HEAD} text-end max-md:pe-4`}>
                {copy.clicks.clicks}
              </th>
              <th scope="col" className={`${HEAD} text-end max-md:hidden`}>
                {copy.trend}
              </th>
            </tr>
          </thead>
          {rows.length > BUTTONS_SHOWN ? (
            <ShowAll
              first={drawn.slice(0, BUTTONS_SHOWN)}
              rest={drawn.slice(BUTTONS_SHOWN)}
              more={`Show all ${rows.length}`}
              fewer="Show fewer"
              columns={4}
            />
          ) : (
            <tbody>{drawn}</tbody>
          )}
        </table>
      )}
    </Panel>
  );
}

function Audience({
  what,
  rows,
}: {
  what: "device" | "country";
  rows: WebRows["admin_page_audience"];
}) {
  const all = audienceOf(what, rows);
  const name = (n: string) => (n === "" ? copy.other : what === "country" ? countryName(n) : n);
  return (
    <Panel id={`web-${what}`} title={what === "device" ? copy.devices : copy.countries}>
      {all.length === 0 ? (
        <Line>{copy.noAudience}</Line>
      ) : (
        <div className="px-4 py-3">
          <Bars
            rows={all.slice(0, 8).map((r) => ({
              key: r.name,
              name: name(r.name),
              figure: `${num(r.visits)} · ${percent(r.share)}`,
              bar: r.share,
            }))}
          />
        </div>
      )}
    </Panel>
  );
}
