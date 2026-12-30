"use client";

import { DenseTable, type DenseColumn } from "@autoverse/ui";
import Link from "../../components/link";
import { carsCopy } from "./copy";
import { carsHref } from "./query";
import { num } from "./words";

const copy = carsCopy.brands;

export interface BrandRow {
  slug: string;
  name: string;
  markets: string;
  cars: number;
  used: number | null;
  noPrice: number;
  /** null: not known. */
  clients: string[] | null;
}

const COLUMNS: DenseColumn<BrandRow>[] = [
  {
    key: "brand",
    header: copy.brand,
    searchText: (r) => [r.name, ...(r.clients ?? [])].join(" "),
    cell: (r) => (
      <Link
        href={carsHref({ brand: r.slug })}
        prefetch={false}
        className="admin-link inline-flex min-h-11 min-w-11 items-center break-words"
      >
        {r.name}
      </Link>
    ),
  },
  {
    key: "market",
    header: carsCopy.car.columns.market,
    cell: (r) => <span className="text-admin-ink-muted">{r.markets || carsCopy.none}</span>,
  },
  { key: "cars", header: copy.cars, kind: "number", cell: (r) => num(r.cars) },
  {
    key: "used",
    header: carsCopy.car.columns.used,
    kind: "number",
    cell: (r) => (r.used === null ? carsCopy.none : num(r.used)),
  },
  { key: "price", header: copy.noPrice, kind: "number", cell: (r) => num(r.noPrice) },
  {
    key: "client",
    header: copy.client,
    cell: (r) =>
      r.clients?.length ? (
        r.clients.join(", ")
      ) : (
        <span className="text-admin-warning">{copy.none}</span>
      ),
  },
];

export function BrandsTable({ brands }: { brands: BrandRow[] }) {
  const without = new Set([
    brands.every((b) => b.used === null) ? "used" : "",
    brands.every((b) => b.clients === null) ? "client" : "",
  ]);
  return (
    <DenseTable
      title={copy.title}
      rows={brands}
      columns={COLUMNS.filter((c) => !without.has(c.key))}
      rowKey={(r) => r.slug}
      pageSize={50}
      empty={copy.noMatches}
      search={{ label: copy.search, noMatches: copy.noMatches }}
    />
  );
}
