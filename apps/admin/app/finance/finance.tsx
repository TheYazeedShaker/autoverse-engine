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
import { aboutWords, figureWords, isNothing, sumWords } from "./money";
import { invoicesCopy } from "./invoices/copy";
import { RunNow } from "./invoices/run-now";
import { invoiceHref, NEW, type FinanceQuery } from "./query";

// The Finance page (A22): what needs doing, the figures, then the invoices, the contracts and
// the exceptions, for the whole company. Behind admin_finance_edit, typed costs and exchange
// rates are changed here (./costs), and behind admin_invoices_edit invoices and payments (./invoices); otherwise in
// the current admin, which the buttons open.

const QUIET = "text-admin-ink-muted text-dense";

interface Props {
  query: FinanceQuery;
  staff: StaffMember;
  /** admin_finance_edit: typed costs and rates can be changed here, by who may. */
  changes: boolean;
  /** admin_invoices_edit: invoices and payments can be changed here, by who may. */
  invoices: boolean;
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

async function Loaded({ query, staff, changes, invoices: here }: Props) {
  const data = await loadFinance(staff, changes, here);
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
          <p>{copy.currencies}</p>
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

const Gap = ({ title, children }: { title: string; children: ReactNode }) => (
  <Panel id={`gap-${title.toLowerCase().replaceAll(" ", "-")}`} title={title}>
    <Line>{children}</Line>
  </Panel>
);

function Todo({ data: { today, invoices, clients, exceptions } }: { data: FinanceData }) {
  const lines = todoLines({
    today,
    invoices: invoices.kind === "ok" ? invoices.data.rows : null,
    clients: clients.kind === "ok" ? clients.data : null,
    exceptions: exceptions.kind === "ok" ? exceptions.data : null,
  });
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

function Figures({ data: { totals, clients, costs, months } }: { data: FinanceData }) {
  const f = copy.figures;
  const unknown = (label: string) => (
    <KpiCard label={label} value={f.unknown} meta={f.unknownNote} tone="error" />
  );
  const paying = clients.kind === "ok" ? recurring(clients.data) : null;
  const late = totals.kind === "ok" ? totalOf(totals.data, "overdue") : null;
  const [month = "", before = ""] = months;
  const spent = costs.kind === "ok" ? hostingAndAi(costs.data, month) : null;
  const was = costs.kind === "ok" ? hostingAndAi(costs.data, before) : null;
  const costsLabel = f.costs(monthWords(month));
  return (
    <section
      aria-label={f.label}
      className="grid grid-cols-2 gap-3 lg:grid-cols-4 [&_dd]:whitespace-pre-line"
    >
      {paying ? (
        <KpiCard
          label={f.recurring}
          value={figureWords(paying.sum)}
          meta={f.recurringNote(paying.contracts)}
          help={{ label: `About ${f.recurring.toLowerCase()}`, text: f.recurringHelp }}
        />
      ) : (
        unknown(f.recurring)
      )}
      {totals.kind === "ok" && late ? (
        <>
          <KpiCard
            label={f.owed}
            value={figureWords(totalOf(totals.data, "outstanding"))}
            meta={isNothing(late) ? f.onTime : f.overdue(aboutWords(late))}
            tone={isNothing(late) ? "success" : "error"}
          />
          <KpiCard
            label={f.invoiced}
            value={figureWords(totalOf(totals.data, "invoiced"))}
            meta={f.collected(aboutWords(totalOf(totals.data, "collected")))}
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
          value={spent ? figureWords(spent) : f.unknown}
          meta={was ? f.lastMonth(aboutWords(was)) : undefined}
        />
      ) : (
        unknown(costsLabel)
      )}
    </section>
  );
}

function Revenue({ data: { revenue, months } }: { data: FinanceData }) {
  const r = copy.revenue;
  const sets = revenue.kind === "ok" ? revenueBars(revenue.data, months) : [];
  return (
    <Panel id="finance-revenue" title={r.title} note={r.note} help={r.help}>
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
          <AsTable label={r.byKind}>
            <Pairs
              rows={revenueByKind(revenue.data).map((k) => ({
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

function Tokens({ data: { tokens, clients, where } }: { data: FinanceData }) {
  const t = copy.tokens;
  const lines =
    tokens.kind === "ok"
      ? tokenLines(tokens.data, clients.kind === "ok" ? clients.data : null, where)
      : [];
  const f = tokens.kind === "ok" ? tokenFigures(tokens.data) : null;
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

function Costs({ data: { costs, months, where, rates } }: { data: FinanceData }) {
  const c = copy.costs;
  const rows = costs.kind === "ok" ? costMonths(costs.data, months) : [];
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
                  {c.month}
                </th>
                {([c.hosting, c.ai, c.other] as const).map((h) => (
                  <th key={h} scope="col" className={`${HEAD} text-end`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.month} className="border-admin-line border-t">
                  <th scope="row" className={`${CELL} text-start font-normal whitespace-nowrap`}>
                    {monthWords(r.month)}
                  </th>
                  {([r.hosting, r.ai, r.other] as const).map((sum, i) => (
                    <td key={i} className={`${CELL} ${NUMBER}`}>
                      {isNothing(sum) ? "–" : sumWords(sum)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <AsTable label={c.byCategory(monthWords(newest))}>
            <Pairs
              rows={costsByCategory(costs.data, newest).map((k) => ({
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
              }))}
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

/** What can be changed here: the typed costs, and beside them the months' exchange rates. */
function Changes({ data: { costs, rates, months, clients } }: { data: FinanceData }) {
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
          <RatesPanel lines={rateLines(rates.data, months)} />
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
