"use client";

import { Button, DenseTable, type DenseColumn } from "@autoverse/ui";
import Form from "next/form";
import Link from "next/link";
import { NativeSelect } from "../leads/inbox/native-select";
import type { ConfiguratorLink } from "./configurator";
import { carsCopy } from "./copy";
import { carsHref } from "./query";
import type { ListedCar } from "./read";
import { CarBadges } from "./view-parts";

// The list, as the approved design draws it, with the brand filter and the configurator link the plan
// adds. Left out because nothing here may write yet: New model, and dragging to reorder.

const copy = carsCopy.list;

export interface CarRow extends Pick<
  ListedCar,
  | "id"
  | "name_en"
  | "brand_name"
  | "badge_label"
  | "year"
  | "body_type"
  | "fuel"
  | "trims"
  | "publish_state"
  | "sale_status"
> {
  /** Its place in the brand's order, from 1. */
  place: number;
  prices: string[];
  configurator: ConfiguratorLink[];
}

const Muted = ({ children }: { children: string }) => (
  <span className="text-admin-ink-muted">{children || carsCopy.none}</span>
);

export function CarsList({
  rows,
  brands,
  brand,
}: {
  rows: readonly CarRow[];
  brands: readonly { slug: string; name: string }[];
  brand: string | null;
}) {
  const c = copy.columns;
  const columns: DenseColumn<CarRow>[] = [
    {
      key: "car",
      header: c.car,
      searchText: (r) => `${r.brand_name} ${r.name_en}`,
      cell: (r) => (
        <span className="flex min-w-0 flex-col">
          <Link
            href={carsHref({ brand, car: r.id })}
            prefetch={false}
            className="admin-link flex min-h-11 w-fit min-w-11 items-center break-words"
          >
            {r.name_en}
          </Link>
          <span className="text-admin-ink-muted text-xs font-normal">
            {[brand ? null : r.brand_name, r.badge_label, r.year].filter(Boolean).join(" · ")}
          </span>
        </span>
      ),
    },
    { key: "order", header: c.order, kind: "number", cell: (r) => r.place },
    {
      key: "body",
      header: c.body,
      cell: (r) => <Muted>{[r.body_type, r.fuel].filter(Boolean).join(", ")}</Muted>,
    },
    { key: "trims", header: c.trims, kind: "number", cell: (r) => r.trims },
    {
      key: "price",
      header: c.price,
      kind: "number",
      cell: (r) =>
        r.prices.length === 0 ? (
          <Muted>{carsCopy.trims.notSet}</Muted>
        ) : (
          <span className="flex flex-col">
            {r.prices.map((p) => (
              <span key={p} className="whitespace-nowrap">
                {p}
              </span>
            ))}
          </span>
        ),
    },
    { key: "state", header: c.state, cell: (r) => <CarBadges car={r} /> },
  ];
  return (
    <DenseTable
      title={copy.title}
      rows={rows}
      columns={columns}
      rowKey={(r) => r.id}
      empty={copy.noneOfBrand}
      search={{ label: copy.search, noMatches: copy.noMatches }}
      filters={
        <Form action="/catalogue" className="flex flex-wrap items-center gap-2">
          <NativeSelect
            key={brand}
            label={copy.brand}
            name="brand"
            defaultValue={brand ?? ""}
            options={[
              { value: "", label: copy.allBrands },
              ...brands.map((b) => ({ value: b.slug, label: b.name })),
            ]}
          />
          <Button type="submit" size="sm" variant="secondary" className="min-h-11">
            {copy.show}
          </Button>
        </Form>
      }
      rowActions={
        rows.some((r) => r.configurator.length > 0)
          ? (r) => (
              // One under the other: two markets side by side don't fit a tablet.
              <span className="flex flex-col items-end">
                {r.configurator.map((l) => (
                  <a
                    key={l.href}
                    href={l.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={carsCopy.openOf(r.name_en, l.market)}
                    className="admin-link text-dense inline-flex min-h-11 min-w-11 items-center justify-end whitespace-nowrap"
                  >
                    {copy.openShort(l.market)}
                  </a>
                ))}
              </span>
            )
          : undefined
      }
    />
  );
}
