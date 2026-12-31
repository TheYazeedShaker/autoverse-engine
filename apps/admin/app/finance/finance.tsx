import { AreaSkeleton } from "../../components/shell/area-skeleton";
import { Button, KpiCard } from "@autoverse/ui";
import Link from "../../components/link";
import { Suspense, type ReactNode } from "react";
import { NameLink } from "../../components/name-link";
import { Panel as ListPanel, PanelLine } from "../../components/overview/panel";
import { TodoList } from "../../components/overview/todo-list";
import { Failure } from "../../components/read-failure";
import type { StaffMember } from "../../lib/auth/decide";
import { count } from "../../lib/commercial/words";
import { AsTable, Bars, CELL, FailedLine, HEAD, Line, NUMBER, Panel } from "../analytics/parts";
import {
  CurrentAdminLink,
  LineList,
  Panel as ViewPanel,
  type ListLine,
} from "../catalogue/view-parts";
import { AwsAgainstBudget } from "./aws";
import { financeCopy as copy } from "./copy";
import { costsCopy } from "./costs/copy";
import { CostsPanel } from "./costs/costs-panel";
import { RatesPanel } from "./costs/rates-panel";
import { rateLines, typedCosts } from "./costs/view";
import { ContractsTable, ExceptionsTable, InvoicesTable } from "./finance-tables";
import { Fold } from "./fold";
import { loadFinance, type FinanceData } from "./load";
import {
  contractLines,
  costMonths,
  costsByCategory,
  currentFinance,
  exceptionLine,
  hostingAndAi,
  invoiceLine,
  monthWords,
  recurring,
  revenueBars,
  revenueByKind,
  todoLines,
  tokenFigures,
  tokenLines,
  totalOf,
} from "./model";
import { addSums, isNothing, type Sum } from "./money";
import { profitOf } from "./profit";
import { invoicesCopy } from "./invoices/copy";
import { RunNow } from "./invoices/run-now";
import { invoiceHref, NEW, type FinanceQuery } from "./query";
import {
  at,
  plainSay,
  rateLine,
  rateNotes,
  revenueInUsd,
  usdSay,
  type Parts,
  type Say,
} from "./usd";
import { profitCopy, usdCopy } from "./usd-copy";

// The Finance page (A22): what needs doing, the figures, then the invoices, the contracts and
// the exceptions, for the whole company. Behind admin_finance_edit, typed costs and exchange
// rates are changed here (./costs), and behind admin_invoices_edit invoices and payments (./invoices); otherwise in
// the current admin, which the buttons open. Behind admin_finance_usd every total is in US dollars (./usd.ts),
// with the profit by client (./profit.ts).

const QUIET = "text-admin-ink-muted text-dense";

interface Props {
  query: FinanceQuery;
  staff: StaffMember;
  /** admin_finance_edit: typed costs and rates can be changed here, by who may. */
  changes: boolean;
  /** admin_invoices_edit: invoices and payments can be changed here, by who may. */
  invoices: boolean;
  /** admin_finance_usd: totals in US dollars, and the profit by client. */
  usd: boolean;
}

export function Finance(props: Props) {
  const { query } = props;
  return (
    <Suspense
      key={`${query.invoices} ${query.contracts} ${query.exceptions}`}
      fallback={<AreaSkeleton area="finance" label={copy.loading} />}
    >
      <Loaded {...props} />
    </Suspense>
  );
}

async function Loaded({ query, staff, changes, invoices: here, usd }: Props) {
  const data = await loadFinance(staff, changes, here, usd);
  const { today, invoices, clients, exceptions, where } = data;
  // Every read refused, missing or down: one line, not ten.
  const reads = [invoices, data.totals, data.revenue, data.tokens, data.costs, clients];
  if (reads.every((r) => r.kind !== "ok"))
    return <Failure kind={kindOf(invoices)} words={copy.failures} retry="/finance" />;
  const contracts = clients.kind === "ok" ? contractLines(clients.data, today, where) : null;
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className={`${QUIET} me-auto flex min-w-0 flex-1 basis-72 flex-col`}>
          <p>
            {where.here && where.editor
              ? invoicesCopy.viewOnly(data.rates !== null)
              : data.rates
                ? costsCopy.viewOnly
                : copy.viewOnly}
          </p>
          <p>{data.usd ? rateLine(ratesOf(data), data.months[0] ?? today) : copy.currencies}</p>
        </div>
        {where.here && where.editor ? (
          <div className="flex flex-wrap items-center gap-2">
            <RunNow />
            <Button asChild size="sm" className="min-h-11">
              <Link href={invoiceHref(NEW)} prefetch={false}>
                {invoicesCopy.new}
              </Link>
            </Button>
          </div>
        ) : where.origin && where.editor ? (
          <CurrentAdminLink primary href={currentFinance(where.origin, "invoices")}>
            {copy.current.new}
          </CurrentAdminLink>
        ) : null}
      </div>
      <Todo data={data} />
      <Figures data={data} />
      {/* Both columns end on the same line, however many months or clients there are. */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 [&>section]:h-full">
        <Revenue data={data} />
        <div className="grid min-w-0 grid-rows-[auto_1fr] gap-3">
          <Tokens data={data} />
          <Costs data={data} />
        </div>
      </div>
      {data.usd ? <Profit data={data} /> : null}
      <Changes data={data} />
      <section id="invoices" className="scroll-mt-20">
        {invoices.kind === "ok" ? (
          <>
            {invoices.data.all > invoices.data.rows.length ? (
              <p className={QUIET}>
                {copy.invoices.limit(invoices.data.rows.length, invoices.data.all)}
              </p>
            ) : null}
            <InvoicesTable
              lines={invoices.data.rows.map((r) => invoiceLine(r, today, where))}
              first={query.invoices}
            />
          </>
        ) : (
          <Gap title={copy.invoices.title}>{copy.failures[invoices.kind]}</Gap>
        )}
      </section>
      <section id="contracts" className="scroll-mt-20">
        {contracts ? (
          <Fold
            title={copy.contracts.title}
            count={contracts.length}
            startOpen={query.contracts !== ""}
          >
            <ContractsTable lines={contracts} first={query.contracts} />
          </Fold>
        ) : (
          <Gap title={copy.contracts.title}>{copy.contracts.failed}</Gap>
        )}
      </section>
      <section id="exceptions" className="scroll-mt-20">
        {exceptions.kind === "ok" ? (
          <Fold
            title={copy.exceptions.title}
            count={exceptions.data.length}
            startOpen={query.exceptions}
          >
            <ExceptionsTable lines={exceptions.data.map((r) => exceptionLine(r, today, where))} />
          </Fold>
        ) : (
          <Gap title={copy.exceptions.title}>
            {exceptions.kind === "missing" ? copy.exceptions.missing : copy.exceptions.failed}
          </Gap>
        )}
      </section>
      <GoTo data={data} />
    </>
  );
}

const kindOf = (read: FinanceData["invoices"]) => (read.kind === "ok" ? "failed" : read.kind);

/** The rates the totals in dollars use; null: they couldn't be read. */
const ratesOf = ({ usd }: FinanceData) => (usd?.kind === "ok" ? usd.data : null);
const sayOf = (data: FinanceData): Say => (data.usd ? usdSay(ratesOf(data)) : plainSay);

const Gap = ({ title, children }: { title: string; children: ReactNode }) => (
  <Panel id={`gap-${title.toLowerCase().replaceAll(" ", "-")}`} title={title}>
    <Line>{children}</Line>
  </Panel>
);

function Todo({ data }: { data: FinanceData }) {
  const { today, months, invoices, clients, exceptions } = data;
  const say = sayOf(data);
  const lines = todoLines(
    {
      today,
      invoices: invoices.kind === "ok" ? invoices.data.rows : null,
      clients: clients.kind === "ok" ? clients.data : null,
      exceptions: exceptions.kind === "ok" ? exceptions.data : null,
    },
    (sum) => say.exact(at(months[0] ?? today, sum)),
  );
  // Nothing to do is said only when everything on the list could be read.
  const failed = [invoices, clients, exceptions].some((r) => r.kind !== "ok");
  return (
    <ListPanel
      id="finance-todo"
      title={copy.todo.title}
      beside={<span className="text-admin-ink-muted text-xs">{copy.todo.note}</span>}
    >
      {failed ? <PanelLine failed>{copy.todo.failed}</PanelLine> : null}
      {lines.length > 0 ? (
        <TodoList lines={lines} />
      ) : failed ? null : (
        <PanelLine>{copy.todo.clear}</PanelLine>
      )}
    </ListPanel>
  );
}

function Figures({ data }: { data: FinanceData }) {
  const { totals, clients, costs, months } = data;
  const f = copy.figures;
  const say = sayOf(data);
  const unknown = (label: string) => (
    <KpiCard label={label} value={f.unknown} meta={f.unknownNote} tone="error" />
  );
  const paying = clients.kind === "ok" ? recurring(clients.data) : null;
  const late = totals.kind === "ok" ? totalOf(totals.data, "overdue") : null;
  const [month = "", before = ""] = months;
  const spent = costs.kind === "ok" ? hostingAndAi(costs.data, month) : null;
  const was = costs.kind === "ok" ? hostingAndAi(costs.data, before) : null;
  const costsLabel = f.costs(monthWords(month));
  // What is owed is worth what this month's rate says; last month's costs, what that month's said.
  const now = (sum: Sum) => at(month, sum);
  const owed = totals.kind === "ok" ? now(totalOf(totals.data, "outstanding")) : [];
  const invoiced = totals.kind === "ok" ? now(totalOf(totals.data, "invoiced")) : [];
  /** The figure's help: what it means, and what it was before it was one amount. */
  const help = (label: string, parts: Parts, words?: string) => {
    const text = [words, say.madeOf(parts)].filter(Boolean).join(" ");
    return text ? { label: `About ${label.toLowerCase()}`, text } : undefined;
  };
  return (
    <section
      aria-label={f.label}
      className="grid grid-cols-2 gap-3 lg:grid-cols-4 [&_dd]:whitespace-pre-line"
    >
      {paying ? (
        <KpiCard
          label={f.recurring}
          value={say.figure(now(paying.sum))}
          meta={f.recurringNote(paying.contracts)}
          help={help(f.recurring, now(paying.sum), f.recurringHelp)}
        />
      ) : (
        unknown(f.recurring)
      )}
      {totals.kind === "ok" && late ? (
        <>
          <KpiCard
            label={f.owed}
            value={say.figure(owed)}
            meta={isNothing(late) ? f.onTime : f.overdue(say.about(now(late)))}
            help={help(f.owed, owed)}
            tone={isNothing(late) ? "success" : "error"}
          />
          <KpiCard
            label={f.invoiced}
            value={say.figure(invoiced)}
            meta={f.collected(say.about(now(totalOf(totals.data, "collected"))))}
            help={help(f.invoiced, invoiced)}
          />
        </>
      ) : (
        <>
          {unknown(f.owed)}
          {unknown(f.invoiced)}
        </>
      )}
      {costs.kind === "ok" ? (
        <KpiCard
          label={costsLabel}
          value={spent ? say.figure(now(spent)) : f.unknown}
          meta={was ? f.lastMonth(say.about(at(before, was))) : undefined}
          help={help(costsLabel, spent ? now(spent) : [])}
        />
      ) : (
        unknown(costsLabel)
      )}
    </section>
  );
}

function Revenue({ data }: { data: FinanceData }) {
  const { revenue, months } = data;
  const r = copy.revenue;
  const one =
    data.usd && revenue.kind === "ok" ? revenueInUsd(revenue.data, months, ratesOf(data)) : null;
  const sets = one?.whole
    ? one.rows.length > 0
      ? [{ currency: "USD" as const, rows: one.rows }]
      : []
    : revenue.kind === "ok"
      ? revenueBars(revenue.data, months)
      : [];
  return (
    <Panel
      id="finance-revenue"
      title={r.title}
      note={r.note}
      help={data.usd ? usdCopy.revenueHelp : r.help}
    >
      {revenue.kind !== "ok" ? (
        <FailedLine>{copy.figures.unknownNote}</FailedLine>
      ) : sets.length === 0 ? (
        <Line>{r.none}</Line>
      ) : (
        <>
          <div className="flex flex-col gap-4 px-4 py-3">
            {sets.map((s) => (
              <div key={s.currency} className="flex flex-col gap-2">
                {sets.length > 1 ? (
                  <h3 className="text-admin-ink-muted text-xs font-semibold">
                    {r.currency[s.currency]}
                  </h3>
                ) : null}
                <Bars rows={s.rows} />
              </div>
            ))}
          </div>
          {one ? (
            <div className="border-admin-line border-t font-semibold">
              <Pairs rows={[{ key: "total", name: usdCopy.yearTotal, figure: one.total }]} />
            </div>
          ) : null}
          <Notes lines={one?.notes ?? []} />
          <AsTable label={r.byKind}>
            <Pairs
              rows={(one?.kinds ?? revenueByKind(revenue.data)).map((k) => ({
                key: k.kind,
                name: copy.kinds[k.kind],
                figure: k.words,
              }))}
            />
          </AsTable>
        </>
      )}
    </Panel>
  );
}

const Notes = ({ lines }: { lines: readonly string[] }) =>
  lines.length > 0 ? (
    <div className="border-admin-line text-admin-ink-muted flex flex-col gap-1 border-t px-4 py-3 text-xs">
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  ) : null;

function Pairs({ rows }: { rows: { key: string; name: ReactNode; figure: string }[] }) {
  return (
    <dl className="divide-admin-line divide-y px-4 pb-2">
      {rows.map((r) => (
        <div key={r.key} className="flex items-baseline justify-between gap-3 py-2">
          <dt className="min-w-0 break-words">{r.name}</dt>
          <dd className="text-end tabular-nums">{r.figure}</dd>
        </div>
      ))}
    </dl>
  );
}

function Tokens({ data }: { data: FinanceData }) {
  const { tokens, clients, where, months } = data;
  const t = copy.tokens;
  const say = sayOf(data);
  const lines =
    tokens.kind === "ok"
      ? tokenLines(tokens.data, clients.kind === "ok" ? clients.data : null, where)
      : [];
  const f =
    tokens.kind === "ok"
      ? tokenFigures(tokens.data, (sum) => say.exact(at(months[0] ?? "", sum)))
      : null;
  return (
    <Panel id="finance-tokens" title={t.title} note={t.note} help={t.help}>
      {!f ? (
        <FailedLine>{copy.figures.unknownNote}</FailedLine>
      ) : lines.length === 0 ? (
        <Line>{t.none}</Line>
      ) : (
        <>
          <dl className="grid grid-cols-3 gap-3 px-4 py-3">
            {(["sold", "used", "expired"] as const).map((k) => (
              <div key={k} className="flex min-w-0 flex-col">
                <dt className="text-admin-ink-muted text-xs">{t[k]}</dt>
                <dd className="text-xl font-semibold tabular-nums">{count(f[k])}</dd>
              </div>
            ))}
          </dl>
          <div className="border-admin-line border-t">
            <Pairs
              rows={[
                { key: "sold", name: t.soldFor, figure: f.soldFor },
                { key: "cost", name: t.cost, figure: f.cost },
              ]}
            />
          </div>
          <h3 className="border-admin-line text-admin-ink-muted border-t px-4 pt-3 text-xs font-semibold">
            {t.byClient}
          </h3>
          <table className="w-full">
            <caption className="sr-only">{`${t.title}, ${t.byClient.toLowerCase()}`}</caption>
            <thead>
              <tr>
                <th scope="col" className={`${HEAD} text-start`}>
                  {t.client}
                </th>
                {([t.sold, t.used, t.expired] as const).map((h) => (
                  <th key={h} scope="col" className={`${HEAD} text-end`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.id} className="border-admin-line border-t">
                  <th scope="row" className={`${CELL} text-start font-normal wrap-anywhere`}>
                    <NameLink name={l.client} href={l.href} />
                  </th>
                  <td className={`${CELL} ${NUMBER}`}>{count(l.sold)}</td>
                  <td className={`${CELL} ${NUMBER}`}>{count(l.used)}</td>
                  <td className={`${CELL} ${NUMBER}`}>{count(l.expired)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </Panel>
  );
}

function Costs({ data }: { data: FinanceData }) {
  const { costs, months, where, rates } = data;
  const c = copy.costs;
  const say = sayOf(data);
  const rows = costs.kind === "ok" ? costMonths(costs.data, months) : [];
  const all = rows.map((r): Parts[number] => [r.month, addSums(r.hosting, r.ai, r.other)]);
  const newest = rows[0]?.month;
  return (
    <Panel id="finance-costs" title={c.title} note={c.note} help={c.help}>
      <AwsAgainstBudget />
      {costs.kind !== "ok" ? (
        <FailedLine>{copy.figures.unknownNote}</FailedLine>
      ) : !newest ? (
        <Line>{c.none}</Line>
      ) : (
        <>
          <table className="w-full">
            <caption className="sr-only">{c.title}</caption>
            <thead>
              <tr>
                <th scope="col" className={`${HEAD} text-start`}>
                  {data.usd ? usdCopy.monthAndTotal : c.month}
                </th>
                {([c.hosting, c.ai, c.other] as const).map((h) => (
                  <th key={h} scope="col" className={`${HEAD} text-end`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, n) => (
                <tr key={r.month} className="border-admin-line border-t">
                  <th scope="row" className={`${CELL} text-start font-normal whitespace-nowrap`}>
                    {monthWords(r.month)}
                    {data.usd ? (
                      <b className="block font-semibold tabular-nums">
                        {say.exact(all.slice(n, n + 1))}
                      </b>
                    ) : null}
                  </th>
                  {([r.hosting, r.ai, r.other] as const).map((sum, i) => (
                    <td key={i} className={`${CELL} ${NUMBER}`}>
                      {isNothing(sum) ? "–" : say.exact(at(r.month, sum))}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <Notes lines={data.usd ? rateNotes(all, ratesOf(data)) : []} />
          <AsTable label={c.byCategory(monthWords(newest))}>
            <Pairs
              rows={costsByCategory(costs.data, newest, (sum) => say.exact(at(newest, sum))).map(
                (k) => ({
                  key: k.category,
                  name: (
                    <>
                      {copy.categories[k.category]}
                      {k.typed ? (
                        <span className="text-admin-ink-muted text-xs">{`, ${c.typed}`}</span>
                      ) : null}
                    </>
                  ),
                  figure: k.words,
                }),
              )}
            />
          </AsTable>
        </>
      )}
      {where.origin && where.editor && !rates ? (
        <div className="border-admin-line border-t px-4 py-2">
          <CurrentAdminLink href={currentFinance(where.origin, "costs")}>
            {c.change}
          </CurrentAdminLink>
        </div>
      ) : null}
    </Panel>
  );
}

/** What each client left us, and what the whole company was left with after the costs for everybody. */
function Profit({ data }: { data: FinanceData }) {
  const { invoices, costs, clients, months, where } = data;
  const p = profitCopy;
  // One part missing would make a profit that isn't one.
  const profit =
    invoices.kind === "ok" && costs.kind === "ok" && clients.kind === "ok"
      ? profitOf({
          invoices: invoices.data,
          costs: costs.data,
          clients: clients.data,
          rates: ratesOf(data),
          today: data.today,
          months,
          where,
        })
      : null;
  return (
    <Panel id="finance-profit" title={p.title} note={p.note} help={p.help}>
      {!profit ? (
        <FailedLine>{p.failed}</FailedLine>
      ) : (
        <>
          {profit.lines.length === 0 ? (
            <Line>{p.none}</Line>
          ) : (
            <table className="w-full">
              <caption className="sr-only">{`${p.title}, ${p.note.toLowerCase()}`}</caption>
              <thead>
                <tr>
                  <th scope="col" className={`${HEAD} text-start`}>
                    {p.columns.client}
                  </th>
                  {[p.columns.invoiced, p.columns.costs, p.columns.profit].map((h) => (
                    <th key={h} scope="col" className={`${HEAD} text-end`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {profit.lines.map((l) => (
                  <tr key={l.id} className="border-admin-line border-t">
                    <th scope="row" className={`${CELL} text-start font-normal wrap-anywhere`}>
                      <NameLink name={l.client} href={l.href} />
                    </th>
                    <td className={`${CELL} ${NUMBER}`}>{l.invoiced}</td>
                    <td className={`${CELL} ${NUMBER}`}>{l.costs}</td>
                    <td className={`${CELL} ${NUMBER}`}>
                      <span className="flex flex-col items-end">
                        <b className="font-semibold">{l.profit}</b>
                        {l.margin ? (
                          <span className="text-admin-ink-muted text-xs">{l.margin}</span>
                        ) : null}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <h3 className="border-admin-line text-admin-ink-muted border-t px-4 pt-3 text-xs font-semibold">
            {p.company}
          </h3>
          <Pairs
            rows={profit.company.map((c) => ({
              key: c.key,
              name: (
                <span className={c.strong ? "font-semibold" : undefined}>
                  {c.name}
                  {c.note ? (
                    <span className="text-admin-ink-muted text-xs">{`, ${c.note}`}</span>
                  ) : null}
                </span>
              ),
              figure: c.figure,
            }))}
          />
          <Notes lines={profit.notes} />
          {profit.shared.length > 0 ? (
            <AsTable label={p.sharedParts}>
              <Pairs rows={profit.shared} />
            </AsTable>
          ) : null}
        </>
      )}
    </Panel>
  );
}

/** What can be changed here: the typed costs, and beside them the months' exchange rates. */
function Changes({ data: { costs, rates, months, clients, usd } }: { data: FinanceData }) {
  if (!rates) return null;
  const rows = clients.kind === "ok" ? clients.data : [];
  return (
    <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
      <ViewPanel title={costsCopy.title}>
        {costs.kind === "ok" ? (
          <CostsPanel
            months={typedCosts(costs.data, months, rows)}
            clients={rows
              .map((r) => ({ value: r.org_id, label: r.name }))
              .sort((a, b) => a.label.localeCompare(b.label, "en"))}
          />
        ) : (
          <FailedLine>{copy.figures.unknownNote}</FailedLine>
        )}
      </ViewPanel>
      <ViewPanel title={costsCopy.rates.title}>
        {rates.kind === "ok" ? (
          <RatesPanel lines={rateLines(rates.data, months)} dollars={usd !== null} />
        ) : (
          <FailedLine>{costsCopy.rates.failed}</FailedLine>
        )}
      </ViewPanel>
    </div>
  );
}

function GoTo({ data: { open, where } }: { data: FinanceData }) {
  const g = copy.go;
  const pages = [
    ["clients", g.clients, g.clientsNote, "/clients"],
    ["plans", g.plans, g.plansNote, "/plans"],
    ["prices", g.prices, g.pricesNote, "/prices"],
    ["analytics", g.analytics, g.analyticsNote, "/analytics"],
    ["changes", g.changes, g.changesNote, "/changes"],
  ] as const;
  const lines: ListLine[] = pages
    .filter(([area]) => open.has(area))
    .map(([key, label, note, href]) => ({ key, label, note, href }));
  if (where.origin)
    lines.push({
      key: "current",
      label: copy.current.open.replace(" ↗", ""),
      href: currentFinance(where.origin),
      outside: true,
    });
  return lines.length > 0 ? <LineList title={g.title} lines={lines} /> : null;
}
