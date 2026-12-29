"use client";

import { DenseTable, type DenseColumn } from "@autoverse/ui";
import { useState } from "react";
import { BrandName, CarName } from "../../lib/live/car-link";
import { dayWords, num } from "../../lib/live/words";
import { Badge } from "../leads/badge";
import { NativeSelect } from "../leads/inbox/native-select";
import { protectionCopy as copy } from "./copy";
import type { BrandRow, PictureRow } from "./model";
import { SHOWS, type Show } from "./query";

const c = copy.columns;

function ShowSelect({ value, onChange }: { value: string; onChange: (to: string) => void }) {
  return (
    <NativeSelect
      label={copy.show.label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      options={[
        { value: "", label: copy.show.all },
        ...SHOWS.map((s) => ({ value: s, label: copy.show[s] })),
      ]}
    />
  );
}

const matches = (show: string, done: boolean) => !show || (show === "yes") === done;

export function BrandsTable({
  rows,
  linked,
  show: first,
}: {
  rows: BrandRow[];
  linked: boolean;
  show: Show | null;
}) {
  const [show, setShow] = useState<string>(first ?? "");
  const columns: DenseColumn<BrandRow>[] = [
    {
      key: "brand",
      header: c.brand,
      searchText: (r) => `${r.name} ${r.cars.join(" ")}`,
      cell: (r) => (
        <span className="flex min-w-0 flex-col max-md:items-end">
          <BrandName slug={r.slug} name={r.name} linked={linked} />
          <span className="text-admin-ink-muted text-xs font-normal">
            {r.protected === r.all ? copy.brands.allCars : r.cars.join(", ")}
          </span>
        </span>
      ),
    },
    { key: "market", header: c.market, cell: (r) => r.marketName ?? "—" },
    {
      key: "done",
      header: c.done,
      kind: "number",
      cell: (r) => copy.figures.of(r.protected, r.all),
    },
    {
      key: "state",
      header: c.state,
      cell: (r) =>
        r.protected === r.all ? (
          <Badge tone="success">{copy.states.protected}</Badge>
        ) : (
          <Badge tone="warning">{r.protected > 0 ? copy.states.part : copy.states.not}</Badge>
        ),
    },
    { key: "since", header: c.since, cell: (r) => dayWords(r.since) },
  ];
  return (
    <DenseTable
      key={show}
      title={copy.brands.title}
      rows={rows.filter((r) => matches(show, r.protected === r.all))}
      columns={columns}
      rowKey={(r) => r.key}
      pageSize={50}
      empty={copy.brands.none}
      search={{ label: copy.brands.search, noMatches: copy.brands.none }}
      filters={<ShowSelect value={show} onChange={setShow} />}
    />
  );
}

const TONES = { protected: "success", not: "warning", unknown: "neutral" } as const;

export function CarsTable({
  rows,
  linked,
  show: firstShow,
  brand: firstBrand,
}: {
  rows: PictureRow[];
  linked: boolean;
  show: Show | null;
  brand: string | null;
}) {
  const brands = [...new Map(rows.map((r) => [r.brand, r.brandName]))];
  const [show, setShow] = useState<string>(firstShow ?? "");
  const [brand, setBrand] = useState(
    brands.some(([slug]) => slug === firstBrand) ? firstBrand! : "",
  );
  const columns: DenseColumn<PictureRow>[] = [
    {
      key: "car",
      header: c.car,
      searchText: (r) => `${r.brandName} ${r.car} ${r.marketName ?? ""}`,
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
      key: "state",
      header: c.state,
      cell: (r) => {
        const why =
          r.state === "unknown"
            ? copy.gone
            : r.reason
              ? copy.reasons[r.reason]
              : r.needsRetry
                ? copy.retry
                : null;
        return (
          <span className="flex flex-col items-start gap-1 max-md:items-end">
            <Badge tone={TONES[r.state]}>{copy.states[r.state]}</Badge>
            {why ? <span className="text-admin-ink-muted text-xs">{why}</span> : null}
          </span>
        );
      },
    },
    {
      key: "version",
      header: c.version,
      kind: "number",
      cell: (r) => (r.keyVersion === null ? "—" : num(r.keyVersion)),
    },
    { key: "made", header: c.made, cell: (r) => dayWords(r.keyMadeAt) },
    { key: "pictures", header: c.pictures, cell: (r) => dayWords(r.picturesAt) },
  ];
  return (
    <DenseTable
      key={`${show} ${brand}`}
      title={copy.cars.title}
      rows={rows.filter(
        (r) =>
          (!brand || r.brand === brand) &&
          (!show || r.state !== "unknown") &&
          matches(show, r.state === "protected"),
      )}
      columns={columns}
      rowKey={(r) => r.key}
      pageSize={50}
      empty={copy.cars.none}
      search={{ label: copy.cars.search, noMatches: copy.cars.none }}
      filters={
        <>
          <NativeSelect
            label={copy.brand.label}
            value={brand}
            onChange={(e) => setBrand(e.target.value)}
            options={[
              { value: "", label: copy.brand.all },
              ...brands.map(([value, label]) => ({ value, label })),
            ]}
          />
          <ShowSelect value={show} onChange={setShow} />
        </>
      }
    />
  );
}
