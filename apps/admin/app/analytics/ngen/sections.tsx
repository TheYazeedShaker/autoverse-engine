import { KpiCard } from "@autoverse/ui";
import { Fragment } from "react";
import { NameLink } from "../../../components/name-link";
import { count, daysBetween } from "../../../lib/commercial/words";
import { shortTime } from "../../leads/inbox/when";
import { marketName } from "../../../lib/shell/markets";
import { list } from "../../catalogue/words";
import { niceTop } from "../lines";
import { AsTable, Bar, Bars, CELL, HEAD, Line, NUMBER, Panel } from "../parts";
import { dayWords, fullDay, percent } from "../words";
import { ngenCopy as copy } from "./copy";
import {
  allowanceOf,
  daysOf,
  FAILED_MOST,
  lastsUntil,
  moneyOf,
  personName,
  rankedBy,
  SOON_DAYS,
  stepsOf,
  type NgenClient,
} from "./figures";
import { ClientsTable, ProblemsTable, type ClientItem } from "./tables";
import type { NgenView } from "./view";
import { lastsWords, statusWords, unitUsd, usd } from "./words";

// The parts of N-Gen's figures, for the Analytics tab and for one client's page. Each is given the view and
// draws what is in it; an amount is drawn only when the database gave one.

const clientHref = (view: NgenView, c: NgenClient | undefined) =>
  c && !c.internal && view.open.has("clients") ? `/clients?client=${c.id}` : null;

/** null: the reader isn't given names. */
const clientOf = (view: NgenView, id: string) => {
  if (!view.answer.names) return null;
  const client = view.all.find((c) => c.id === id);
  return { name: client?.name ?? copy.former, href: clientHref(view, client) };
};

export function Figures({ view }: { view: NgenView }) {
  const { totals, rows, answer } = view;
  const k = copy.kpi;
  const money = answer.money ? moneyOf(rows, answer.token_usd) : null;
  const help = (label: string, text: string) => ({ label: `About ${label.toLowerCase()}`, text });
  const clients = view.clients.filter((c) => !c.internal).length;
  const grid = "grid grid-cols-2 gap-3";
  return (
    <section aria-label={copy.figures} className="flex flex-col gap-3">
      <div className={`${grid} lg:grid-cols-4`}>
        <KpiCard
          label={k.tokens}
          value={count(totals.tokens)}
          meta={view.chosen ? undefined : k.tokensNote(totals.users, clients)}
        />
        <KpiCard label={k.pictures} value={count(totals.pictures)} meta={k.picturesNote} />
        <KpiCard label={k.people} value={count(totals.people)} meta={k.peopleNote} />
        <KpiCard
          label={k.failed}
          value={count(totals.failed)}
          meta={
            totals.asked > 0
              ? k.failedNote(percent(totals.failedShare), count(totals.asked))
              : undefined
          }
          help={help(k.failed, k.failedHelp)}
        />
      </div>
      {money ? (
        <div className={`${grid} md:grid-cols-3`}>
          <KpiCard
            label={k.cost}
            value={usd(money.cost)}
            meta={money.each === null ? k.noPaid : k.costNote(usd(money.each))}
            help={help(k.cost, k.costHelp)}
          />
          <KpiCard
            label={k.value}
            value={money.value === null ? copy.lasts.none : usd(money.value)}
            meta={answer.token_usd ? k.valueNote(unitUsd(answer.token_usd)) : k.noPrice}
            help={help(k.value, k.valueHelp)}
          />
          <KpiCard
            label={k.margin}
            value={money.margin === null ? copy.lasts.none : `${money.margin}%`}
            meta={
              money.value
                ? money.value >= money.cost
                  ? k.over(usd(money.value - money.cost))
                  : k.under(usd(money.cost - money.value))
                : undefined
            }
            tone={money.value && money.value < money.cost ? "error" : "neutral"}
          />
        </div>
      ) : null}
    </section>
  );
}

function toItem(view: NgenView, c: NgenClient): ClientItem {
  const w = copy.clients;
  const tokens = allowanceOf(c);
  const lasts = lastsUntil(c, view.today);
  const rows = view.rows.filter((r) => r.client === c.id);
  const money = view.answer.money ? moneyOf(rows, view.answer.token_usd) : null;
  const unknown = view.market && !c.internal && view.places.marketsOf(c.id).length === 0;
  return {
    id: c.id,
    name: c.name ?? copy.former,
    href: clientHref(view, c),
    under: [statusWords(c), unknown ? w.marketUnknown : null].filter(Boolean).join(" · "),
    tokens: tokens && {
      used: w.of(count(tokens.used), count(tokens.has)),
      percent: tokens.has > 0 ? (tokens.used / tokens.has) * 100 : 0,
      note: `${w.left(count(tokens.left))} · ${
        tokens.renewsOn
          ? w.renews(dayWords(tokens.renewsOn))
          : c.status === "trial"
            ? w.wholeTrial
            : w.noRenewal
      }`,
    },
    lasts: lastsWords(lasts).until,
    pace: lastsWords(lasts).pace,
    soon:
      lasts.kind === "empty" ||
      (lasts.kind === "until" && daysBetween(view.today, lasts.day) <= SOON_DAYS),
    pictures: count(rows.reduce((n, r) => n + r.pictures, 0)),
    money: money && {
      cost: money.cost ? usd(money.cost) : copy.lasts.none,
      note: money.value ? w.worth(usd(money.value), money.margin ?? 0) : w.noTokens,
    },
  };
}

/** Whose tokens end first is first; then the ones that used most. */
export function Clients({ view }: { view: NgenView }) {
  const items = view.clients.map((c) => ({ c, item: toItem(view, c) }));
  const day = (c: NgenClient) => {
    const lasts = lastsUntil(c, view.today);
    return lasts.kind === "empty" ? "" : lasts.kind === "until" ? lasts.day : "9";
  };
  items.sort((a, b) => day(a.c).localeCompare(day(b.c)) || b.c.week - a.c.week);
  return (
    <div className="flex flex-col gap-2">
      <ClientsTable rows={items.map((i) => i.item)} money={view.answer.money} />
      <p className="text-admin-ink-muted text-xs">{copy.clients.help}</p>
    </div>
  );
}

export function Steps({ view }: { view: NgenView }) {
  const steps = stepsOf(view.rows);
  const all = steps.reduce((n, s) => n + s.usd, 0);
  if (!view.answer.money || all <= 0) return null;
  return (
    <Panel id="ngen-steps" title={copy.steps.title}>
      <div className="px-4 py-3">
        <Bars
          rows={steps.map((s) => ({
            key: s.key,
            name: copy.steps[s.key],
            figure: `${usd(s.usd)} · ${percent((s.usd / all) * 100)}`,
            bar: (s.usd / all) * 100,
          }))}
        />
      </div>
    </Panel>
  );
}

/** One column for each day; the table under it has every number for a keyboard or a screen reader. */
export function Daily({ view }: { view: NgenView }) {
  const d = copy.daily;
  const days = daysOf(view.rows, view.answer.days, view.today);
  const [first, last] = [days[0], days.at(-1)];
  const best = days.reduce((a, b) => (b.pictures > a.pictures ? b : a), { day: "", pictures: 0 });
  if (!first || !last || best.pictures === 0)
    return (
      <Panel id="ngen-daily" title={d.title}>
        <Line>{copy.noPictures}</Line>
      </Panel>
    );
  const top = niceTop(best.pictures);
  const middle = days[Math.floor((days.length - 1) / 2)];
  const scale = "text-admin-ink-muted text-xs tabular-nums";
  return (
    <Panel
      id="ngen-daily"
      title={d.title}
      note={d.busiest(dayWords(best.day), count(best.pictures))}
    >
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-1 px-4 py-3">
        <div aria-hidden="true" className={`flex flex-col justify-between text-end ${scale}`}>
          <span>{count(top)}</span>
          <span>0</span>
        </div>
        <div
          role="img"
          aria-label={d.label(fullDay(first.day), fullDay(last.day), count(best.pictures))}
          className="border-admin-line-strong flex h-44 items-end gap-px border-b"
        >
          {days.map((day) => (
            <span
              key={day.day}
              title={`${dayWords(day.day)}: ${count(day.pictures)}`}
              className="flex h-full flex-1 items-end justify-center"
            >
              <span
                className="bg-admin-ink w-full max-w-6 rounded-t-xs"
                style={{ height: `${(day.pictures / top) * 100}%` }}
              />
            </span>
          ))}
        </div>
        <div aria-hidden="true" className={`col-start-2 flex justify-between ${scale}`}>
          {[first, middle, last].map((day, i) => (
            <span key={i}>{day ? dayWords(day.day) : null}</span>
          ))}
        </div>
      </div>
      <AsTable label={d.table}>
        <table aria-labelledby="ngen-daily" className="w-full border-collapse">
          <thead>
            <tr>
              <th scope="col" className={`${HEAD} text-start`}>
                {d.day}
              </th>
              <th scope="col" className={`${HEAD} text-end`}>
                {copy.clients.pictures}
              </th>
            </tr>
          </thead>
          <tbody>
            {[...days].reverse().map((day) => (
              <tr key={day.day} className="border-admin-line border-t">
                <th scope="row" className={`${CELL} text-start font-normal`}>
                  {fullDay(day.day)}
                </th>
                <td className={`${CELL} ${NUMBER}`}>{count(day.pictures)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </AsTable>
    </Panel>
  );
}

const RANKED = 8;

export function Rankings({ view }: { view: NgenView }) {
  const { rows, answer, places } = view;
  // A car of several markets stays in the list, named with them, though no total has its pictures.
  const several = view.apart.filter((r) => r.car && places.carOf(r.car).markets.length > 1);
  const b = copy.by;
  const none = { name: copy.notRecorded, href: null };
  const people = rankedBy(rows, (r) => `${r.client} ${r.person}`).map((r) => {
    const [client = "", person = ""] = (r.key ?? "").split(" ");
    return {
      ...r,
      label: { name: personName(answer, person), href: null },
      of: view.chosen ? null : clientOf(view, client),
    };
  });
  const lists = [
    ...(answer.names ? [{ id: "person", title: b.person, list: people }] : []),
    {
      id: "car",
      title: b.car,
      list: rankedBy([...rows, ...several], (r) => r.car).map((r) => {
        const car = r.key === null ? null : places.carOf(r.key);
        return {
          ...r,
          label: car ?? none,
          of:
            view.market && car && car.markets.length > 1
              ? { name: list(car.markets.map(marketName)), href: null }
              : null,
        };
      }),
    },
    ...(["size", "tool"] as const).map((id) => ({
      id,
      title: b[id],
      list: rankedBy(rows, (r) => r[id]).map((r) => ({
        ...r,
        label: { name: r.key ?? copy.notRecorded, href: null },
        of: null,
      })),
    })),
  ];
  if (view.totals.pictures === 0 && several.length === 0) return null;
  return (
    <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
      {lists.map(({ id, title, list: all }) => {
        if (all.length === 0) return null;
        const most = Math.max(...all.map((r) => r.pictures));
        const rest = all.slice(RANKED);
        return (
          <Panel key={id} id={`ngen-${id}`} title={title}>
            <ul className="flex flex-col gap-2.5 px-4 py-3">
              {all.slice(0, RANKED).map((r) => (
                <li key={r.key ?? "none"} className="flex flex-col gap-1">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 break-words">
                      <NameLink name={r.label.name} href={r.label.href} inLine />
                      {r.of ? (
                        <span className="text-admin-ink-muted text-xs">
                          {" · "}
                          <NameLink {...r.of} inLine />
                        </span>
                      ) : null}
                    </span>
                    <span className="text-admin-ink-muted shrink-0 tabular-nums">
                      {count(r.pictures)}
                    </span>
                  </span>
                  <Bar value={(r.pictures / most) * 100} />
                </li>
              ))}
              {rest.length > 0 ? (
                <li className="text-admin-ink-muted text-xs">
                  {b.more(rest.length, count(rest.reduce((n, r) => n + r.pictures, 0)))}
                </li>
              ) : null}
            </ul>
          </Panel>
        );
      })}
    </div>
  );
}

export function Problems({ view }: { view: NgenView }) {
  const { failed, answer } = view;
  const why = new Map<string, number>();
  for (const f of failed) {
    const reason = f.why ?? copy.notRecorded;
    why.set(reason, (why.get(reason) ?? 0) + 1);
  }
  return (
    <Fragment>
      {failed.length > 0 ? (
        <Panel id="ngen-why" title={copy.why.title} help={copy.why.help}>
          <div className="px-4 py-3">
            <Bars
              rows={[...why]
                .sort((a, b) => b[1] - a[1])
                .map(([name, n]) => ({
                  key: name,
                  name,
                  figure: count(n),
                  bar: (n / failed.length) * 100,
                }))}
            />
          </div>
        </Panel>
      ) : null}
      <ProblemsTable
        rows={failed.map((f, i) => ({
          key: `${f.at} ${i}`,
          tool: f.tool,
          person: answer.names ? personName(answer, f.person) : null,
          client: view.chosen ? null : clientOf(view, f.client),
          why: f.why ?? copy.notRecorded,
          when: shortTime(f.at),
        }))}
      />
      {answer.failed.length >= FAILED_MOST ? (
        <p className="text-admin-ink-muted text-xs">{copy.problems.capped}</p>
      ) : null}
    </Fragment>
  );
}
