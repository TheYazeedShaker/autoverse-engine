import { AreaSkeleton } from "../../components/shell/area-skeleton";
import { KpiCard } from "@autoverse/ui";
import Link from "../../components/link";
import { Suspense } from "react";
import { Failure } from "../../components/read-failure";
import type { StaffMember } from "../../lib/auth/decide";
import { count } from "../../lib/commercial/words";
import { leftOutWords } from "../../lib/cars/directory";
import { marketName } from "../../lib/shell/markets";
import { currentAdmin } from "../catalogue/configurator";
import { CurrentAdminLink, FigureRow } from "../catalogue/view-parts";
import { marketsWords } from "./brands";
import { ClientsTable, UnlinkedTable } from "./clients-table";
import { clientsCopy as copy } from "./copy";
import { OpenToSupport } from "./limits-parts";
import { AddClient } from "./edit-client";
import { editCopy } from "./edit-copy";
import { loadClients } from "./load";
import { reportCopy } from "./report/copy";
import { reportsHref } from "./report/view";
import { byWhatEndsFirst, SHOWS, toItem, type Show } from "./words";

// The clients (A16), as the approved design draws them: the figures, one row per client with
// what ends soonest first, then the brands nobody is linked to. The market in the top bar picks all of
// it. A client's market is its brands' own, from the Catalogue; one nobody knows stays and says so.

interface Asked {
  staff: StaffMember;
  show: Show | null;
  /** The monthly reports are switched on. */
  reports: boolean;
}

export function Clients(asked: Asked) {
  return (
    <Suspense fallback={<AreaSkeleton area="clients" label={copy.loading} />}>
      <List {...asked} />
    </Suspense>
  );
}

async function List({ staff, show: asked, reports }: Asked) {
  const read = await loadClients(staff);
  if (read.kind !== "ok")
    return <Failure kind={read.kind} words={copy.failures} retry="/clients" />;
  const { today, market, cars, left, shared, unlinked, origin, limitsFailed, editing } = read.data;
  const show = asked === "archived" && !editing ? null : asked;
  // Where clients are changed, an archived one is out of the way: a list of its own.
  const away = (c: (typeof read.data.clients)[number]) => editing && c.row.status === "ended";
  const archived = read.data.clients.filter(away);
  const here = read.data.clients.filter((c) => !away(c));
  const clients = show === "archived" ? archived : here;
  const items = byWhatEndsFirst(
    clients.filter(
      (c) =>
        !show ||
        show === "archived" ||
        (c.row.kind === "client" &&
          (show === "over" ? c.over !== null : SHOWS[show](c.row, today))),
    ),
    today,
  ).map((c) => toItem(c, today));
  const theirs = here.filter((c) => c.row.kind === "client");
  const users = theirs.map((c) => c.users);
  const k = copy.kpi;
  const line = "text-admin-ink-muted text-dense";
  return (
    <>
      <FigureRow>
        <KpiCard label={k.clients} value={count(theirs.length)} meta={k.clientsNote} />
        <KpiCard
          label={k.trial}
          value={count(theirs.filter((c) => c.row.subscription_status === "trial").length)}
          meta={k.trialNote}
        />
        {unlinked ? (
          <KpiCard label={k.unlinked} value={count(unlinked.length)} meta={k.unlinkedNote} />
        ) : null}
        <KpiCard
          label={k.users}
          value={
            users.every((n) => n !== null)
              ? count(users.reduce<number>((sum, n) => sum + (n ?? 0), 0))
              : copy.none
          }
          meta={k.usersNote}
        />
      </FigureRow>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className={`${line} me-auto`}>
          {market === null
            ? null
            : `${cars === "ok" ? copy.inMarket(marketName(market), left) : copy.everyMarket[cars]} `}
          {show === "archived"
            ? editCopy.list.only
            : show
              ? copy.only[show]
              : copy.soon(items.filter((i) => i.due).length)}
        </p>
        {show ? (
          <Link href="/clients" className="admin-link text-dense flex min-h-11 items-center">
            {copy.showAll}
          </Link>
        ) : archived.length > 0 ? (
          <Link
            href="/clients?show=archived"
            className="admin-link text-dense flex min-h-11 items-center"
          >
            {editCopy.list.archived(archived.length)}
          </Link>
        ) : null}
        {reports ? (
          <Link href={reportsHref()} className="admin-link text-dense flex min-h-11 items-center">
            {reportCopy.open}
          </Link>
        ) : null}
        {editing ? (
          <AddClient />
        ) : origin ? (
          <CurrentAdminLink primary href={currentAdmin.clients(origin)}>
            {copy.add}
          </CurrentAdminLink>
        ) : null}
      </div>
      <OpenToSupport clients={clients.map((c) => ({ id: c.row.org_id, name: c.row.name }))} />
      {shared ? <p className={line}>{leftOutWords(shared)}</p> : null}
      <ClientsTable
        clients={items}
        empty={
          show === "archived"
            ? editCopy.list.none
            : show === "over" && limitsFailed
              ? copy.overFailed
              : show
                ? copy.noneOfThem
                : left > 0 && market
                  ? copy.noneInMarket(marketName(market))
                  : copy.empty
        }
      />
      {unlinked ? (
        <UnlinkedTable
          brands={unlinked.map((b) => ({
            key: b.key,
            name: b.name,
            href: b.href,
            market: marketsWords(b.markets) || copy.unknownMarket,
            cars: b.cars,
            used: b.used === null ? copy.none : count(b.used),
            link: editing ? null : origin && currentAdmin.client(origin, b.key),
          }))}
          give={
            editing
              ? theirs
                  .map((c) => ({ id: c.row.org_id, name: c.row.name }))
                  .sort((a, b) => a.name.localeCompare(b.name, "en"))
              : null
          }
        />
      ) : null}
    </>
  );
}
