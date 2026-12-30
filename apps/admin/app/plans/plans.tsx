import { AreaSkeleton } from "../../components/shell/area-skeleton";
import { Suspense } from "react";
import { ClientLinks, type NamedClient } from "../../components/client-links";
import { MarketNote } from "../../components/market-note";
import { NameLink } from "../../components/name-link";
import { Failure } from "../../components/read-failure";
import type { StaffMember } from "../../lib/auth/decide";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { readPlans, type PlansDocument } from "../../lib/commercial/plans-read";
import { featureWords, money, plural } from "../../lib/commercial/words";
import { openAreas } from "../../lib/shell/open-areas";
import { CELL, HEAD, Opener, Panel } from "../analytics/parts";
import { clientsInMarket } from "../clients/records";
import { Badge } from "../leads/badge";
import { plansCopy as copy } from "./copy";
import { featureGroups, onPlan } from "./words";

// The plans (A20, view only), built from the system's own pieces: no approved design exists (D10). The
// plans side by side, then what each includes, grouped by product. The names are the data's (D13). On a
// phone each plan is its own list, folded, so nothing scrolls sideways.

type Plan = PlansDocument["plans"][number];

export function Plans({ staff }: { staff: StaffMember }) {
  return (
    <>
      <Suspense>
        <MarketNote staff={staff}>{copy.everyMarket}</MarketNote>
      </Suspense>
      <Suspense fallback={<AreaSkeleton area="plans" label={copy.loading} />}>
        <Document staff={staff} />
      </Suspense>
    </>
  );
}

async function Document({ staff }: { staff: StaffMember }) {
  const [read, clients, open] = await Promise.all([
    readPlans(await serverClient(), await requestLogger()),
    clientsInMarket(staff),
    openAreas(staff),
  ]);
  if (read.kind !== "ok") return <Failure kind={read.kind} words={copy.failures} retry="/plans" />;
  const { plans, money_withheld: hidden } = read.data;
  const line = "text-admin-ink-muted text-dense";
  if (plans.length === 0) return <p className={line}>{copy.empty}</p>;
  return (
    <>
      <p className={line}>{copy.viewOnly}</p>
      <ul className="grid gap-3 md:grid-cols-3">
        {plans.map((p) => (
          <PlanCard
            key={p.id}
            plan={p}
            hidden={hidden}
            clients={
              clients.kind === "ok"
                ? {
                    here: onPlan(p.id, clients.data.rows),
                    elsewhere: onPlan(p.id, clients.data.elsewhere).length,
                  }
                : null
            }
            linked={open.has("clients")}
          />
        ))}
      </ul>
      {clients.kind === "failed" ? (
        <p role="status" className="text-admin-error text-dense">
          {copy.clientsFailed}
        </p>
      ) : null}
      {hidden ? <p className={line}>{copy.hiddenWhy}</p> : null}
      <Includes doc={read.data} />
      <p className={line}>
        {copy.trialNote} {copy.exceptionNote}{" "}
        {open.has("prices") ? <NameLink inLine name={copy.seeExceptions} href="/prices" /> : null}
      </p>
    </>
  );
}

function PlanCard({
  plan: p,
  hidden,
  clients,
  linked,
}: {
  plan: Plan;
  hidden: boolean;
  /** Who is on it; null when that isn't known. */
  clients: { here: NamedClient[]; elsewhere: number } | null;
  linked: boolean;
}) {
  const per = (amount: number | null, words: string) =>
    amount !== null && p.currency ? `${money(amount, p.currency)} ${words}` : null;
  const [month, year] = [per(p.price_monthly, "a month"), per(p.price_yearly, "a year")];
  return (
    <li className="admin-card border-admin-line text-dense flex min-w-0 flex-col gap-2 rounded-lg border px-4 py-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="me-auto text-lg font-semibold break-words">{p.name}</h2>
        <Badge tone={p.active ? "success" : "neutral"}>
          {p.active ? copy.onSale : copy.offSale}
        </Badge>
      </div>
      {hidden ? (
        <p className="text-admin-ink-muted">{copy.hidden}</p>
      ) : (
        <p>
          <b className="tabular-nums">{month ?? year ?? copy.noPrice}</b>
          {month && year ? <span className="text-admin-ink-muted"> or {year}</span> : null}
        </p>
      )}
      {p.description ? <p className="text-admin-ink-muted break-words">{p.description}</p> : null}
      <p className="text-admin-ink-muted">{plural(p.contracts, "contract")} on it</p>
      {clients ? (
        <p className="break-words">
          {clients.here.length > 0 ? (
            <>
              <span className="text-admin-ink-muted">{copy.clients}</span>
              <ClientLinks clients={clients.here} linked={linked} />
            </>
          ) : (
            <span className="text-admin-ink-muted">
              {clients.elsewhere > 0 ? copy.noneHere : copy.noClients}
            </span>
          )}
          {clients.here.length > 0 && clients.elsewhere > 0 ? (
            <span className="text-admin-ink-muted">. {copy.elsewhere(clients.elsewhere)}</span>
          ) : null}
        </p>
      ) : null}
    </li>
  );
}

function Includes({ doc }: { doc: PlansDocument }) {
  const groups = featureGroups(doc);
  const value = (p: Plan, f: PlansDocument["features"][number]) => {
    const words = featureWords(f.kind, p.features[f.key]);
    return words === "No" || words === "—" ? (
      <span className="text-admin-ink-muted">{words}</span>
    ) : (
      words
    );
  };
  return (
    <Panel id="plans-includes" title={copy.includes}>
      <table className="hidden w-full table-fixed border-collapse md:table">
        <caption className="sr-only">{copy.includes}</caption>
        <thead>
          <tr className="border-admin-line border-b">
            <th scope="col" className={`${HEAD} text-start`}>
              {copy.feature}
            </th>
            {doc.plans.map((p) => (
              <th key={p.id} scope="col" className={`${HEAD} text-start break-words`}>
                {p.name}
              </th>
            ))}
          </tr>
        </thead>
        {groups.map((g) => (
          <tbody key={g.key} className="border-admin-line border-b last:border-b-0">
            <tr>
              <th
                scope="colgroup"
                colSpan={doc.plans.length + 1}
                className="bg-admin-well px-4 py-2 text-start font-semibold"
              >
                {g.name}
              </th>
            </tr>
            {g.features.map((f) => (
              <tr key={f.key} className="border-admin-line border-t">
                <th scope="row" className={`${CELL} text-start font-normal break-words`}>
                  {f.label}
                  {f.help ? (
                    <span className="text-admin-ink-muted block text-xs">{f.help}</span>
                  ) : null}
                </th>
                {doc.plans.map((p) => (
                  <td key={p.id} className={`${CELL} tabular-nums break-words`}>
                    {value(p, f)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
      <div className="md:hidden">
        {doc.plans.map((p) => (
          <details key={p.id} className="group border-admin-line border-b last:border-b-0">
            <summary className="focus-visible:outline-admin-focus flex min-h-11 cursor-pointer items-center px-4 font-semibold focus-visible:outline-2 focus-visible:-outline-offset-2">
              <Opener>{p.name}</Opener>
            </summary>
            {groups.map((g) => (
              <section key={g.key} aria-label={`${p.name}: ${g.name}`} className="px-4 pb-3">
                <h3 className="text-admin-ink-muted py-1 text-xs font-semibold tracking-wide uppercase">
                  {g.name}
                </h3>
                <dl className="flex flex-col gap-1">
                  {g.features.map((f) => (
                    <div key={f.key} className="flex items-baseline justify-between gap-3">
                      <dt className="min-w-0 break-words">{f.label}</dt>
                      <dd className="shrink-0 text-end tabular-nums">{value(p, f)}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </details>
        ))}
      </div>
    </Panel>
  );
}
