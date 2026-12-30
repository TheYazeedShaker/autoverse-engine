"use client";

import { CopyButton, DenseTable, type DenseColumn } from "@autoverse/ui";
import Link from "../../components/link";
import { useState } from "react";
import { NativeSelect } from "../leads/inbox/native-select";
import { carsCopy } from "./copy";
import type { CatalogueCar, Side } from "./groups";
import { carsHref } from "./query";

// Links to hand out: a row for each car in each market, with its address and its website code to copy.
// The addresses are the ones clients already use; nothing here makes or changes one.

const copy = carsCopy.handOut;

interface Row extends Side {
  car: Pick<CatalogueCar, "id" | "name" | "brand" | "brandName">;
}

const COLUMNS: DenseColumn<Row>[] = [
  {
    key: "car",
    header: carsCopy.car.columns.car,
    searchText: (r) => `${r.car.brandName} ${r.car.name} ${r.marketName}`,
    cell: (r) => (
      <span className="flex min-w-0 flex-col">
        <Link
          href={carsHref({ car: r.car.id })}
          prefetch={false}
          className="admin-link inline-flex min-h-11 w-fit min-w-11 items-center break-words"
        >
          {r.car.name}
        </Link>
        <span className="text-admin-ink-muted text-xs font-normal">
          {`${r.car.brandName} · ${r.marketName}`}
        </span>
      </span>
    ),
  },
  {
    key: "working",
    header: copy.working,
    cell: (r) =>
      r.health ? (
        <span className={HEALTH_INK[r.health]}>{copy.states[r.health]}</span>
      ) : (
        carsCopy.none
      ),
  },
  {
    key: "link",
    header: copy.configurator,
    cell: (r) => (
      <span className="inline-flex flex-wrap items-center gap-2 max-md:justify-end">
        <CopyButton
          text={r.href ?? ""}
          label={copy.copyLink}
          name={copy.copyLinkOf(r.car.name, r.marketName)}
        />
        <a
          href={r.href ?? undefined}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={carsCopy.openOf(r.car.name, r.marketName)}
          className="admin-link inline-flex min-h-11 min-w-11 items-center"
        >
          {copy.open}
        </a>
      </span>
    ),
  },
  {
    key: "code",
    header: copy.code,
    cell: (r) => (
      <CopyButton
        text={r.code ?? ""}
        label={copy.copyCode}
        name={copy.copyCodeOf(r.car.name, r.marketName)}
      />
    ),
  },
];

const HEALTH_INK = {
  working: "text-admin-success font-semibold",
  failing: "text-admin-error font-semibold",
  unchecked: "text-admin-ink-muted",
} as const;

export function LinksTable({ cars, brand: first }: { cars: CatalogueCar[]; brand: string | null }) {
  const brands = [...new Map(cars.map((c) => [c.brand, c.brandName]))];
  const [brand, setBrand] = useState(brands.some(([slug]) => slug === first) ? (first ?? "") : "");
  const rows: Row[] = cars
    .filter((c) => !brand || c.brand === brand)
    .flatMap(({ id, name, brand: slug, brandName, sides }) =>
      sides
        .filter((s) => s.href && s.code)
        .map((s) => ({ ...s, car: { id, name, brand: slug, brandName } })),
    );
  const knowsHealth = rows.some((r) => r.health);
  return (
    <DenseTable
      // Another brand starts at its first page.
      key={brand}
      title={copy.title}
      rows={rows}
      columns={COLUMNS.filter((c) => c.key !== "working" || knowsHealth)}
      rowKey={(r) => r.key}
      pageSize={50}
      empty={copy.none}
      search={{ label: carsCopy.browse.search, noMatches: carsCopy.browse.none }}
      filters={
        <NativeSelect
          label={carsCopy.brands.brand}
          value={brand}
          onChange={(e) => setBrand(e.target.value)}
          options={[
            { value: "", label: "All brands" },
            ...brands.map(([value, label]) => ({ value, label })),
          ]}
        />
      }
    />
  );
}
