"use client";

import { DenseTable, type DenseColumn } from "@autoverse/ui";
import Link from "../../components/link";
import { NameLink } from "../../components/name-link";
import { CurrentAdminLink } from "../catalogue/view-parts";
import { Badge } from "../leads/badge";
import { clientsCopy as copy } from "./copy";
import { Notice, useDialog } from "../catalogue/markets/parts";
import { GiveBrand } from "./edit-brands";
import { editCopy } from "./edit-copy";
import { Small as Act } from "./edit-parts";
import type { Standing } from "./words";

// The two lists, as the approved design draws them: the clients, and the brands nobody is linked to.

/** What the browser is given: only what the list shows, already in words. */
export interface ClientItem {
  id: string;
  name: string;
  /** Under the name: its markets. */
  under: string;
  brands: { name: string; href: string | null; cars: number | null }[];
  plan: string;
  standing: Standing;
  /** How it is past its plan; null when it isn't. */
  over: string | null;
  /** Ends or renews soon, or should have. */
  due: boolean;
  users: string;
  used: string;
}

const c = copy.columns;
const Small = ({ children }: { children: string }) => (
  <span className="text-admin-ink-muted text-xs font-normal">{children}</span>
);
const END = "max-md:items-end";

const CLIENTS: DenseColumn<ClientItem>[] = [
  {
    key: "client",
    header: c.client,
    searchText: (r) => `${r.name} ${r.under}`,
    cell: (r) => (
      <span className="flex min-w-0 flex-col">
        <Link
          href={`/clients?client=${r.id}`}
          prefetch={false}
          className="admin-link inline-flex min-h-11 min-w-11 items-center self-start wrap-anywhere"
        >
          {r.name}
        </Link>
        <Small>{r.under}</Small>
      </span>
    ),
  },
  {
    key: "brands",
    header: c.brands,
    searchText: (r) => r.brands.map((b) => b.name).join(" "),
    cell: (r) =>
      r.brands.length > 0 ? (
        <span className={`flex flex-col ${END}`}>
          {r.brands.map((b) => (
            <span key={b.name} className="flex flex-wrap items-center gap-x-2">
              <NameLink name={b.name} href={b.href} />
              {b.cars === null ? null : <Small>{copy.cars(b.cars)}</Small>}
            </span>
          ))}
        </span>
      ) : (
        <Small>{copy.noBrands}</Small>
      ),
  },
  {
    key: "plan",
    header: c.plan,
    cell: (r) => (
      <span className={`inline-flex flex-col items-start gap-1 ${END}`}>
        <Badge tone={r.standing.tone}>{r.standing.label}</Badge>
        <Small>{r.plan}</Small>
        {r.over ? (
          <>
            <Badge tone="warning">{copy.pastPlan}</Badge>
            <Small>{r.over}</Small>
          </>
        ) : null}
      </span>
    ),
  },
  {
    key: "contract",
    header: c.contract,
    cell: (r) =>
      r.standing.note ? (
        <span className={r.due ? "font-semibold" : undefined}>{r.standing.note}</span>
      ) : (
        copy.none
      ),
  },
  { key: "users", header: c.users, kind: "number", cell: (r) => r.users },
  { key: "used", header: c.used, kind: "number", cell: (r) => r.used },
];

export function ClientsTable({
  clients,
  empty,
}: {
  clients: readonly ClientItem[];
  empty: string;
}) {
  return (
    <DenseTable
      title={copy.title}
      rows={clients}
      columns={CLIENTS}
      rowKey={(r) => r.id}
      empty={empty}
      search={{ label: copy.search, noMatches: copy.noMatches }}
      pageSize={50}
    />
  );
}

export interface UnlinkedItem {
  key: string;
  name: string;
  href: string | null;
  market: string;
  cars: number;
  used: string;
  /** The brand's page in today's admin, where it is linked; null for someone who may not. */
  link: string | null;
}

const UNLINKED: DenseColumn<UnlinkedItem>[] = [
  { key: "brand", header: c.brand, cell: (r) => <NameLink name={r.name} href={r.href} /> },
  { key: "market", header: c.market, cell: (r) => r.market },
  { key: "cars", header: c.cars, kind: "number", cell: (r) => String(r.cars) },
  { key: "used", header: c.used, kind: "number", cell: (r) => r.used },
];

export function UnlinkedTable({
  brands,
  give,
}: {
  brands: readonly UnlinkedItem[];
  /** The clients one can be given to; null where clients aren't changed. */
  give: { id: string; name: string }[] | null;
}) {
  // Kept here, not in the row: a brand that was given away leaves the list.
  const dialog = useDialog<UnlinkedItem>();
  return (
    <>
      <Notice>{dialog.notice}</Notice>
      <DenseTable
        title={copy.unlinked.title}
        rows={brands}
        columns={UNLINKED}
        rowKey={(r) => r.key}
        empty={copy.unlinked.none}
        rowActions={
          give && give.length > 0
            ? (r) => (
                <Act name={editCopy.brand.giveName(r.name)} onClick={(o) => dialog.begin(r, o)}>
                  {editCopy.brand.give}
                </Act>
              )
            : brands.some((b) => b.link)
              ? (r) =>
                  r.link ? (
                    <CurrentAdminLink href={r.link}>{copy.unlinked.link}</CurrentAdminLink>
                  ) : null
              : undefined
        }
      />
      {give && dialog.open ? (
        <GiveBrand
          brand={{ id: dialog.open.what.key, name: dialog.open.what.name }}
          clients={give}
          opener={dialog.open.opener}
          onClose={dialog.close}
          onDone={() => dialog.done(editCopy.brand.done.added)}
        />
      ) : null}
    </>
  );
}
