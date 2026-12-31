import { KpiCard, TabRow } from "@autoverse/ui";
import Link from "../../../components/link";
import type { ReactNode } from "react";
import { NameLink } from "../../../components/name-link";
import { Lines, niceTop } from "../lines";
import { AsTable, Bars, CELL, FailedLine, HEAD, Line, NUMBER, Panel } from "../parts";
import {
  changeWords,
  countryName,
  dayWords,
  duration,
  num,
  percent,
  shortChange,
  trendInk,
} from "../words";
import { webCopy } from "../web/copy";
import { pagesCopy as copy } from "./copy";
import type { Chosen, LatestVisit, OurPages, PageGroup, Share } from "./model";

// Our own pages (Analytics' second tab), in the cards of the approved Analytics design. All: is interest
// growing, and which pages bring it. One group: who opened it, how far they read, and what they pressed.

const SIDE = "max-md:hidden";
const when = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Cairo",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});
const tone = (c: OurPages["figures"]["visitsChange"]) =>
  c?.kind === "up" ? "success" : c?.kind === "down" ? "error" : "neutral";

export function OurPagesView({
  group,
  data,
  latest,
  table,
  days,
  hrefOf,
}: {
  group: Chosen;
  data: OurPages;
  /** Undefined: not for this group or this person. Null: it couldn't be read. */
  latest?: LatestVisit[] | null;
  /** The brochures' and the showroom's own table, in place of the plain one. */
  table?: ReactNode;
  /** The period's length, for "vs the previous 30 days". */
  days: number;
  hrefOf: (group: PageGroup) => string;
}) {
  const f = data.figures;
  return (
    <>
      <section aria-label={copy.groups[group]} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard
          label={copy.kpis.visits}
          value={num(f.visits)}
          meta={changeWords(f.visitsChange, days) ?? undefined}
          tone={tone(f.visitsChange)}
          help={{ label: "About visits", text: copy.help.visits }}
        />
        <KpiCard
          label={copy.kpis.visitors}
          value={num(f.visitors)}
          meta={changeWords(f.visitorsChange, days) ?? undefined}
          tone={tone(f.visitorsChange)}
          help={{ label: "About visitors", text: copy.help.visitors }}
        />
        <KpiCard
          label={copy.kpis.time}
          value={duration(f.seconds)}
          meta={
            f.seconds === null ? copy.timeNone : copy.timeFrom(num(f.measured), num(f.openings))
          }
          help={{ label: "About time on a page", text: copy.help.time }}
        />
        <KpiCard
          label={copy.kpis.phones}
          value={percent(f.phones?.share ?? null)}
          meta={f.phones ? copy.phonesOf(num(f.phones.visits)) : undefined}
        />
      </section>
      {group === "all" ? <Groups data={data} hrefOf={hrefOf} /> : null}
      <Chart days={data.days} />
      {latest === undefined ? null : <Latest rows={latest} />}
      {table ?? (data.pages.length > 1 ? <Pages rows={data.pages} /> : null)}
      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
        {group === "all" ? null : (
          <Shares
            id="reach"
            title={copy.reach.title}
            help={copy.reach.help}
            rows={data.reach ?? []}
            none={data.reach ? webCopy.sections.none : copy.reach.notMeasured}
            most={12}
          />
        )}
        <Panel id="from" title={copy.from.title} help={copy.from.help}>
          <div className="flex flex-col gap-4 px-4 py-3">
            <Bars rows={bars(data.from.map((r) => ({ ...r, name: r.name || copy.from.direct })))} />
            <div className="flex flex-col gap-2">
              <h3 className="text-admin-ink-muted text-xs font-semibold">{copy.from.campaigns}</h3>
              {data.campaigns.length > 0 ? (
                <Bars rows={bars(data.campaigns)} />
              ) : (
                <p className="text-admin-ink-muted">{copy.from.noCampaign}</p>
              )}
            </div>
          </div>
        </Panel>
        <Shares
          id="countries"
          title={copy.countries}
          rows={data.countries.map((r) => ({
            ...r,
            name: r.name ? countryName(r.name) : webCopy.other,
          }))}
          none={webCopy.noAudience}
        />
        <Shares
          id="languages"
          title={copy.languages}
          rows={data.languages.map((r) => ({ ...r, name: r.name || webCopy.other }))}
          none={webCopy.noAudience}
        />
        <Shares id="devices" title={copy.devices} rows={data.devices} none={webCopy.noAudience} />
      </div>
      <Buttons rows={data.buttons} />
      {data.problems ? <Problems rows={data.problems} /> : null}
    </>
  );
}

const bars = (rows: readonly Share[]) =>
  rows.map((r) => ({
    key: r.name,
    name: r.name,
    figure: `${num(r.visits)} · ${percent(r.share)}`,
    bar: r.share,
  }));

function Shares({
  id,
  title,
  help,
  rows,
  none,
  most = 8,
}: {
  id: string;
  title: string;
  help?: string;
  rows: readonly Share[];
  none: string;
  most?: number;
}) {
  return (
    <Panel id={id} title={title} help={help}>
      {rows.length === 0 ? (
        <Line>{none}</Line>
      ) : (
        <div className="px-4 py-3">
          <Bars rows={bars(rows.slice(0, most))} />
        </div>
      )}
    </Panel>
  );
}

function Table({
  id,
  title,
  help,
  note,
  heads,
  children,
  under,
}: {
  id: string;
  title: string;
  help?: string;
  note?: string;
  /** [words, classes]: a number column says so in its classes. */
  heads: readonly (readonly [string, string])[];
  children: ReactNode;
  under?: ReactNode;
}) {
  return (
    <Panel id={id} title={title} help={help} note={note}>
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
        <tbody>{children}</tbody>
      </table>
      {under}
    </Panel>
  );
}

const ROW = "border-admin-line border-t";
const NAME = `${CELL} text-start font-semibold break-words`;

function Groups({ data, hrefOf }: { data: OurPages; hrefOf: (group: PageGroup) => string }) {
  const not = data.groups.filter((g) => !g.figures).map((g) => copy.groups[g.group]);
  return (
    <Table
      id="groups"
      title={copy.compare.title}
      heads={[
        [copy.compare.group, "text-start"],
        [copy.kpis.visits, "text-end"],
        [copy.kpis.visitors, "text-end max-md:pe-4"],
        [copy.time, `text-end ${SIDE}`],
        [copy.compare.last, `text-end ${SIDE}`],
        [copy.trend, `text-end ${SIDE}`],
      ]}
      under={
        not.length > 0 ? (
          <p className="text-admin-ink-muted border-admin-line border-t px-4 py-3 text-xs">
            {copy.compare.notCountedNote(not.join(", "))}
          </p>
        ) : null
      }
    >
      {data.groups.map(({ group, figures: g, since }) => (
        <tr key={group} className={ROW}>
          <th scope="row" className={NAME}>
            <NameLink name={copy.groups[group]} href={g ? hrefOf(group) : null} />
            {since ? (
              <span className="text-admin-ink-muted block text-xs font-normal">
                {copy.since(dayWords(since))}
              </span>
            ) : null}
            {g ? (
              <span className="text-admin-ink-muted block text-xs font-normal md:hidden">
                {[
                  g.lastAt && `${copy.compare.last} ${when.format(new Date(g.lastAt))}`,
                  g.change && shortChange(g.change),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            ) : null}
          </th>
          {g ? (
            <>
              <td className={`${CELL} ${NUMBER}`}>{num(g.visits)}</td>
              <td className={`${CELL} ${NUMBER} max-md:pe-4`}>{num(g.visitors)}</td>
              <td className={`${CELL} ${NUMBER} ${SIDE}`}>{duration(g.seconds)}</td>
              <td className={`${CELL} ${NUMBER} ${SIDE} whitespace-nowrap`}>
                {g.lastAt ? when.format(new Date(g.lastAt)) : "—"}
              </td>
              <td className={`${CELL} ${NUMBER} ${SIDE} whitespace-nowrap ${trendInk(g.change)}`}>
                {shortChange(g.change)}
              </td>
            </>
          ) : (
            <td colSpan={5} className={`${CELL} text-admin-ink-muted text-end`}>
              {copy.compare.notCounted}
            </td>
          )}
        </tr>
      ))}
    </Table>
  );
}

function Chart({ days }: { days: OurPages["days"] }) {
  const [now, before] = [days.map((d) => d.now), days.map((d) => d.before)];
  const top = niceTop(Math.max(0, ...now.map((n) => n ?? 0), ...before.map((n) => n ?? 0)));
  const last = days.length - 1;
  const labels = [...new Set([0, Math.round(last / 2), last])].flatMap((i) => days[i] ?? []);
  const figure = (n: number | null) => (n === null ? "—" : num(n));
  return (
    <Panel
      id="days"
      title={copy.chart.title}
      note={before.some((n) => n !== null) ? copy.chart.note : undefined}
    >
      <div className="flex gap-2 px-4 py-3">
        <div
          aria-hidden="true"
          className="text-admin-ink-muted flex h-45 shrink-0 flex-col justify-between text-end text-xs leading-none tabular-nums"
        >
          <span>{num(top)}</span>
          <span>{num(top / 2)}</span>
          <span>0</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="h-45">
            <Lines label={copy.chart.label} solid={now} dashed={before} top={top} />
          </div>
          <div
            aria-hidden="true"
            className="text-admin-ink-muted flex justify-between pt-1 text-xs tabular-nums"
          >
            {labels.map((d) => (
              <span key={d.day}>{dayWords(d.day)}</span>
            ))}
          </div>
        </div>
      </div>
      <AsTable label={copy.table}>
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th scope="col" className={`${HEAD} text-start`}>
                {copy.day}
              </th>
              <th scope="col" className={`${HEAD} text-end`}>
                {copy.kpis.visits}
              </th>
            </tr>
          </thead>
          <tbody>
            {days.map((d) => (
              <tr key={d.day} className={ROW}>
                <th scope="row" className={`${CELL} text-start font-normal`}>
                  {dayWords(d.day)}
                </th>
                <td className={`${CELL} ${NUMBER}`}>{figure(d.now)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </AsTable>
    </Panel>
  );
}

function Latest({ rows }: { rows: LatestVisit[] | null }) {
  const o = copy.opens;
  const read = (n: number | null) => (n === null ? "—" : n >= 100 ? o.end : o.share(n));
  if (!rows || rows.length === 0)
    return (
      <Panel id="opens" title={o.title}>
        {rows ? <Line>{o.none}</Line> : <FailedLine>{copy.latestFailed}</FailedLine>}
      </Panel>
    );
  return (
    <Table
      id="opens"
      title={o.title}
      note={o.note}
      heads={[
        [o.when, "text-start"],
        [copy.page, `text-start ${SIDE}`],
        [o.where, "text-start"],
        [o.on, `text-start ${SIDE}`],
        [copy.time, "text-end"],
        [o.read, "text-end"],
      ]}
    >
      {rows.map((r) => (
        <tr key={r.key} className={ROW}>
          <th scope="row" className={`${CELL} text-start font-semibold tabular-nums`}>
            {when.format(new Date(r.at))}
            <span className="text-admin-ink-muted block text-xs font-normal md:hidden">
              {r.page}
            </span>
          </th>
          <td className={`${CELL} ${SIDE}`}>{r.page}</td>
          <td className={CELL}>{r.country ? countryName(r.country) : webCopy.other}</td>
          <td className={`${CELL} ${SIDE}`}>{r.device}</td>
          <td className={`${CELL} ${NUMBER}`}>{duration(r.seconds)}</td>
          <td className={`${CELL} ${NUMBER}`}>{read(r.read)}</td>
        </tr>
      ))}
    </Table>
  );
}

function Pages({ rows }: { rows: OurPages["pages"] }) {
  return (
    <Table
      id="pages"
      title={copy.pages}
      heads={[
        [copy.page, "text-start"],
        [copy.kpis.visits, "text-end"],
        [copy.kpis.visitors, "text-end max-md:pe-4"],
        [copy.time, `text-end ${SIDE}`],
        [copy.trend, `text-end ${SIDE}`],
      ]}
    >
      {rows.map((p) => (
        <tr key={p.key} className={ROW}>
          <th scope="row" className={NAME}>
            {p.name}
            {p.detail ? (
              <span className="text-admin-ink-muted text-xs font-normal"> · {p.detail}</span>
            ) : null}
          </th>
          <td className={`${CELL} ${NUMBER}`}>{num(p.visits)}</td>
          <td className={`${CELL} ${NUMBER} max-md:pe-4`}>{num(p.visitors)}</td>
          <td className={`${CELL} ${NUMBER} ${SIDE}`}>{duration(p.seconds)}</td>
          <td className={`${CELL} ${NUMBER} ${SIDE} whitespace-nowrap ${trendInk(p.change)}`}>
            {shortChange(p.change)}
          </td>
        </tr>
      ))}
    </Table>
  );
}

function Buttons({ rows }: { rows: OurPages["buttons"] }) {
  const c = webCopy.clicks;
  if (rows.length === 0)
    return (
      <Panel id="buttons" title={c.title}>
        <Line>{c.none}</Line>
      </Panel>
    );
  return (
    <Table
      id="buttons"
      title={c.title}
      heads={[
        [c.button, "text-start"],
        [c.leads, `text-start ${SIDE}`],
        [c.clicks, "text-end max-md:pe-4"],
        [copy.trend, `text-end ${SIDE}`],
      ]}
    >
      {rows.map((b) => (
        <tr key={b.key} className={ROW}>
          <th scope="row" className={NAME}>
            {b.label}
            <span className="text-admin-ink-muted block text-xs font-normal break-all md:hidden">
              {b.to}
            </span>
          </th>
          <td className={`${CELL} text-admin-ink-muted break-all ${SIDE}`}>{b.to}</td>
          <td className={`${CELL} ${NUMBER} max-md:pe-4`}>{num(b.clicks)}</td>
          <td className={`${CELL} ${NUMBER} ${SIDE} whitespace-nowrap ${trendInk(b.change)}`}>
            {shortChange(b.change)}
          </td>
        </tr>
      ))}
    </Table>
  );
}

function Problems({ rows }: { rows: NonNullable<OurPages["problems"]> }) {
  const p = copy.problems;
  if (rows.length === 0)
    return (
      <Panel id="problems" title={p.title} help={p.help}>
        <Line>{p.none}</Line>
      </Panel>
    );
  return (
    <Table
      id="problems"
      title={p.title}
      help={p.help}
      heads={[
        [p.page, "text-start"],
        [p.dead, "text-end"],
        [p.repeated, "text-end"],
      ]}
    >
      {rows.map((r) => (
        <tr key={r.page} className={ROW}>
          <th scope="row" className={NAME}>
            {r.page}
          </th>
          <td className={`${CELL} ${NUMBER}`}>{num(r.dead)}</td>
          <td className={`${CELL} ${NUMBER}`}>{num(r.repeated)}</td>
        </tr>
      ))}
    </Table>
  );
}

/** The row of page groups. */
export function GroupTabs({
  current,
  hrefOf,
}: {
  current: Chosen;
  hrefOf: (group: Chosen) => string;
}) {
  return (
    <nav aria-label={copy.groupsLabel} className="min-w-0">
      <TabRow className="gap-2">
        {(Object.keys(copy.groups) as Chosen[]).map((g) => (
          <li key={g}>
            <Link
              href={hrefOf(g)}
              prefetch={false}
              aria-current={g === current ? "page" : undefined}
              className={[
                "flex min-h-11 items-center rounded-full border px-4 text-xs font-semibold",
                "focus-visible:outline-admin-focus focus-visible:outline-2 focus-visible:outline-offset-2",
                g === current
                  ? "bg-admin-ink text-admin-panel border-transparent"
                  : "border-admin-line-strong text-admin-ink-muted hover:text-admin-ink",
              ].join(" ")}
            >
              {copy.groups[g]}
            </Link>
          </li>
        ))}
      </TabRow>
    </nav>
  );
}
