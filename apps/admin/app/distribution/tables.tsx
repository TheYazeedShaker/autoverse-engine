"use client";

import { DenseTable, type DenseColumn } from "@autoverse/ui";
import Link from "../../components/link";
import { useState } from "react";
import { BrandName, CarName } from "../../lib/live/car-link";
import { dayWords, num } from "../../lib/live/words";
import { Badge } from "../leads/badge";
import { NativeSelect } from "../leads/inbox/native-select";
import { whereCopy } from "./copy";
import { useSiteActions } from "./edit/changes";
import type { Brand, CarRow, ListedRow, WebsiteRow } from "./model";
import { STATES, whereHref, type SiteState } from "./query";

const TONES = { allowed: "success", new: "warning", blocked: "neutral", ours: "neutral" } as const;
const State = ({ state }: { state: SiteState | null }) =>
  state ? <Badge tone={TONES[state]}>{whereCopy.states[state]}</Badge> : "—";
const Host = ({ children }: { children: string }) => (
  <span className="font-semibold wrap-anywhere">{children}</span>
);

const brandOptions = (brands: Iterable<Brand>) => [
  { value: "", label: whereCopy.websites.allBrands },
  ...[...new Map([...brands].map((b) => [b.slug, b.name]))]
    .sort(([, a], [, b]) => a.localeCompare(b, "en"))
    .map(([value, label]) => ({ value, label })),
];

export function WebsitesTable({
  rows,
  linked,
  brand: firstBrand,
  show: firstShow,
}: {
  rows: WebsiteRow[];
  linked: boolean;
  brand: string | null;
  show: SiteState | null;
}) {
  const copy = whereCopy.websites;
  const brands = brandOptions(rows.flatMap((r) => r.brands));
  const [brand, setBrand] = useState(brands.some((b) => b.value === firstBrand) ? firstBrand! : "");
  const knowsState = rows.some((r) => r.state);
  const [show, setShow] = useState<string>((knowsState && firstShow) || "");
  const actions = useSiteActions();
  const columns: DenseColumn<WebsiteRow>[] = [
    {
      key: "website",
      header: copy.columns.website,
      searchText: (r) => `${r.host} ${r.brands.map((b) => b.name).join(" ")}`,
      cell: (r) => <Host>{r.host}</Host>,
    },
    {
      key: "brands",
      header: copy.columns.brands,
      cell: (r) => (
        <span className="inline-flex flex-wrap items-center gap-x-3 max-md:justify-end">
          {r.brands.map((b) => (
            <BrandName key={b.slug} {...b} linked={linked} />
          ))}
        </span>
      ),
    },
    { key: "cars", header: copy.columns.cars, kind: "number", cell: (r) => num(r.cars) },
    {
      key: "opens",
      header: copy.columns.opens,
      kind: "number",
      cell: (r) => (r.opens === null ? "—" : num(r.opens)),
    },
    { key: "state", header: copy.columns.state, cell: (r) => <State state={r.state} /> },
  ];
  return (
    <DenseTable<WebsiteRow>
      // Another filter starts at its first page.
      key={`${brand} ${show}`}
      title={copy.title}
      rows={rows.filter(
        (r) => (!brand || r.brands.some((b) => b.slug === brand)) && (!show || r.state === show),
      )}
      columns={columns}
      rowKey={(r) => r.host}
      empty={rows.length === 0 ? copy.empty : copy.none}
      {...(actions ? { rowActions: (r) => actions(r.host, r.state, r.opens) } : {})}
      search={{ label: copy.search, noMatches: copy.none }}
      filters={
        <>
          <NativeSelect
            label={copy.brand}
            value={brand}
            onChange={(e) => setBrand(e.target.value)}
            options={brands}
          />
          {knowsState ? (
            <NativeSelect
              label={copy.show}
              value={show}
              onChange={(e) => setShow(e.target.value)}
              options={[
                { value: "", label: copy.all },
                ...STATES.map((s) => ({ value: s, label: whereCopy.states[s] })),
              ]}
            />
          ) : null}
        </>
      }
    />
  );
}

/** Websites named in a car's row before "and 3 more". */
const NAMED = 3;

export function CarsTable({
  rows,
  linked,
  brand: firstBrand,
  car,
}: {
  rows: CarRow[];
  linked: boolean;
  brand: string | null;
  car: string | null;
}) {
  const copy = whereCopy.cars;
  const brands = brandOptions(rows.map((r) => ({ slug: r.brand, name: r.brandName })));
  const [brand, setBrand] = useState(brands.some((b) => b.value === firstBrand) ? firstBrand! : "");
  const columns: DenseColumn<CarRow>[] = [
    {
      key: "car",
      header: copy.columns.car,
      searchText: (r) =>
        `${r.brandName} ${r.car} ${r.marketName ?? ""} ${r.websites.map((w) => w.host).join(" ")}`,
      cell: (r) => (
        <CarName
          id={r.carId}
          name={r.car}
          under={[r.brandName, r.marketName].filter(Boolean).join(" · ")}
          linked={linked}
        />
      ),
    },
    {
      key: "websites",
      header: copy.columns.websites,
      cell: (r) => {
        if (r.websites.length === 0)
          return <span className="text-admin-ink-muted">{copy.nowhere}</span>;
        const named = car ? r.websites : r.websites.slice(0, NAMED);
        const left = r.websites.length - named.length;
        return (
          <ul className="flex flex-col gap-0.5">
            {named.map((w) => (
              <li key={w.host} className="wrap-anywhere">
                {w.host} <span className="text-admin-ink-muted tabular-nums">{num(w.opens)}</span>
              </li>
            ))}
            {left > 0 ? (
              <li>
                <Link
                  href={whereHref({ car: r.carId })}
                  prefetch={false}
                  className="admin-link inline-flex min-h-11 min-w-11 items-center"
                >
                  {copy.more(left)}
                  <span className="sr-only">{`: ${r.car}`}</span>
                </Link>
              </li>
            ) : null}
          </ul>
        );
      },
    },
    { key: "opens", header: copy.columns.opens, kind: "number", cell: (r) => num(r.opens) },
  ];
  return (
    <DenseTable
      key={brand}
      title={copy.title}
      rows={rows.filter((r) => !brand || r.brand === brand)}
      columns={columns}
      rowKey={(r) => r.key}
      pageSize={50}
      footer={car ? "paged" : "always"}
      empty={copy.empty}
      {...(car
        ? {}
        : {
            search: { label: copy.search, noMatches: copy.none },
            filters: (
              <NativeSelect
                label={whereCopy.websites.brand}
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                options={brands}
              />
            ),
          })}
    />
  );
}

export function ListsTable({ rows }: { rows: ListedRow[] }) {
  const copy = whereCopy.lists;
  const actions = useSiteActions();
  const columns: DenseColumn<ListedRow>[] = [
    {
      key: "website",
      header: copy.columns.website,
      searchText: (r) => r.host,
      cell: (r) => <Host>{r.host}</Host>,
    },
    {
      key: "state",
      header: copy.columns.state,
      // Here a website on no list is one that was turned away.
      cell: (r) =>
        r.state === "new" ? (
          <Badge tone="warning">{copy.turnedAway}</Badge>
        ) : (
          <State state={r.state} />
        ),
    },
    { key: "since", header: copy.columns.since, cell: (r) => dayWords(r.since) },
    { key: "tries", header: copy.columns.tries, kind: "number", cell: (r) => num(r.tries) },
    { key: "last", header: copy.columns.last, cell: (r) => dayWords(r.lastTry) },
  ];
  return (
    <DenseTable<ListedRow>
      title={copy.title}
      rows={rows}
      columns={columns}
      rowKey={(r) => r.host}
      empty={copy.empty}
      search={{ label: copy.search, noMatches: copy.none }}
      {...(actions ? { rowActions: (r) => actions(r.host, r.state) } : {})}
    />
  );
}
