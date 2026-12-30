import { Bar } from "../../../app/analytics/parts";
import { ngenView } from "../../../app/analytics/ngen/load";
import { ngenIsOpen } from "../../../app/analytics/ngen/request";
import { standing } from "../../../app/clients/words";
import { invoiceHref } from "../../../app/finance/query";
import type { StaffMember } from "../../../lib/auth/decide";
import type { StaffArea } from "../../../lib/auth/roles";
import { count } from "../../../lib/commercial/words";
import { aheadOf, clientLines } from "../../../lib/overview/ahead";
import { askInvoices } from "../../../lib/overview/asks";
import { v2Copy } from "../../../lib/overview/copy-v2";
import { dateIn } from "../../../lib/overview/figures";
import { dayWords } from "../../../app/analytics/words";
import Link from "../../link";
import { Panel, PanelLine } from "../panel";
import { clientsHere } from "./names";
import { MoreLink, QUIET, ROW } from "./parts";

const today = () => dateIn("Africa/Cairo", new Date());
/** N-Gen's own answer for the last 7 days; "missing" where this admin or this person has none. */
const nGenFor = async (staff: StaffMember) =>
  (await ngenIsOpen(staff)) ? ngenView(staff, 7, null) : "missing";

/** The clients with a contract or a trial, and what is left of their N-Gen tokens. */
export async function Clients({ staff }: { staff: StaffMember }) {
  const copy = v2Copy.clients;
  const [clients, ngen] = await Promise.all([clientsHere(staff), nGenFor(staff)]);
  const known = ngen && ngen !== "missing" ? ngen.answer.clients : null;
  const { lines, more } = clientLines(clients ?? [], known);
  return (
    <Panel
      id="overview-clients"
      title={copy.title}
      beside={<MoreLink href="/clients">{copy.all}</MoreLink>}
    >
      {!clients ? (
        <PanelLine failed>{copy.failed}</PanelLine>
      ) : lines.length === 0 ? (
        <PanelLine>{copy.empty}</PanelLine>
      ) : (
        <>
          {ngen === null ? <PanelLine failed>{copy.tokensFailed}</PanelLine> : null}
          <ul className="divide-admin-line divide-y">
            {lines.map(({ row, tokens }) => {
              const { label, note } = standing(
                { ...row, status: row.subscription_status },
                today(),
              );
              return (
                <li key={row.org_id}>
                  <Link
                    href={`/clients?client=${encodeURIComponent(row.org_id)}`}
                    prefetch={false}
                    className={`${ROW} flex-wrap gap-y-2`}
                  >
                    <span className="min-w-0 flex-[1.2] basis-48 wrap-anywhere">
                      <b className="block font-semibold">{row.name}</b>
                      <span className={QUIET}>
                        {[row.plan_name, label, note].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    {known ? (
                      <span className="flex min-w-0 flex-[1.6] basis-56 flex-col gap-1">
                        {tokens ? (
                          <>
                            <span className="flex justify-between gap-2">
                              <span>{copy.left}</span>
                              <b className="font-semibold tabular-nums">
                                {copy.of(count(tokens.left), count(tokens.has))}
                              </b>
                            </span>
                            <Bar value={tokens.has > 0 ? (100 * tokens.left) / tokens.has : 0} />
                            <span className={QUIET}>
                              {tokens.week > 0
                                ? copy.used(count(tokens.week))
                                : tokens.used > 0
                                  ? copy.quiet
                                  : copy.never}
                            </span>
                          </>
                        ) : (
                          <span className={QUIET}>{copy.noTokens}</span>
                        )}
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
          {more > 0 ? <PanelLine>{copy.more(more)}</PanelLine> : null}
        </>
      )}
    </Panel>
  );
}

/** The dates of the next 60 days: contracts, trials, tokens and, for who reads finance, invoices. */
export async function ComingUp({
  staff,
  open,
}: {
  staff: StaffMember;
  open: ReadonlySet<StaffArea>;
}) {
  const copy = v2Copy.ahead;
  const [mayClients, mayMoney] = [open.has("clients"), open.has("finance")];
  const [clients, ngen, invoices] = await Promise.all([
    mayClients ? clientsHere(staff) : null,
    mayClients ? nGenFor(staff) : ("missing" as const),
    mayMoney ? askInvoices() : null,
  ]);
  const failed =
    (mayClients && !clients) || ngen === null || (invoices !== null && invoices.kind !== "ok");
  const { lines, more } = aheadOf({
    today: today(),
    clients,
    ngen: ngen && ngen !== "missing" ? ngen.answer.clients : null,
    invoices: invoices?.kind === "ok" ? invoices.data.rows : null,
  });
  return (
    <Panel
      id="overview-ahead"
      title={copy.title}
      beside={<span className={`${QUIET} ms-auto`}>{copy.note}</span>}
    >
      {failed ? <PanelLine failed>{copy.failed}</PanelLine> : null}
      {lines.length > 0 ? (
        <ul className="divide-admin-line divide-y">
          {lines.map((l) => (
            <li key={l.key}>
              <Link
                href={
                  l.kind === "invoice"
                    ? invoiceHref(l.org)
                    : `/clients?client=${encodeURIComponent(l.org)}&tab=${l.kind === "tokens" ? "studio" : "plan"}`
                }
                prefetch={false}
                className={ROW}
              >
                <b className="min-w-14 font-semibold whitespace-nowrap tabular-nums">
                  {l.day ? dayWords(l.day) : copy.open}
                </b>
                <span className="min-w-0 wrap-anywhere">
                  {copy.say[l.kind](
                    l.name,
                    typeof l.what === "number" ? count(l.what) : (l.what ?? ""),
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : failed ? null : (
        <PanelLine>{copy.empty}</PanelLine>
      )}
      {more > 0 ? <PanelLine>{copy.more(more)}</PanelLine> : null}
    </Panel>
  );
}
