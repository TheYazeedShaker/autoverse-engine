"use client";

import { DenseTable, type DenseColumn } from "@autoverse/ui";
import { useState } from "react";
import Link from "../../components/link";
import { NameLink } from "../../components/name-link";
import { Badge } from "../leads/badge";
import { NativeSelect } from "../leads/inbox/native-select";
import { brochuresCopy } from "./copy";
import { inFilter, type Line } from "./line";
import { FILTERS, type BrochuresQuery, type Filter } from "./query";

// The brochures by car, with the state and brand filters. The page gives it every line of the chosen
// market, so nothing here asks the server again.

const copy = brochuresCopy;
const t = copy.table;
const TONES = { published: "success", work: "warning", down: "neutral", none: "neutral" } as const;
const NEW_TAB = { target: "_blank", rel: "noopener noreferrer" } as const;
const ACTION =
  "admin-link inline-flex min-h-11 min-w-11 items-center text-dense font-semibold whitespace-nowrap";
const NOTE = "text-admin-ink-muted text-xs font-normal";

const whose = (l: Line) => `${l.name}, ${l.marketName}`;

function State({ line: l }: { line: Line }) {
  return (
    <span className="flex flex-col items-start gap-1 max-md:items-end">
      <Badge tone={TONES[l.state]}>{copy.states[l.state]}</Badge>
      {l.earlier ? <span className={NOTE}>{copy.earlier}</span> : null}
      {l.work && l.state === "published" ? <span className={NOTE}>{copy.newVersion}</span> : null}
      {l.changed ? <span className={NOTE}>{copy.changed}</span> : null}
    </span>
  );
}

function Actions({ line: l }: { line: Line }) {
  return (
    <>
      {l.pageHref ? (
        <Link href={l.pageHref} aria-label={copy.detailsOf(whose(l))} className={ACTION}>
          {copy.details}
        </Link>
      ) : null}
      {l.openHref ? (
        <a href={l.openHref} {...NEW_TAB} aria-label={copy.openOf(whose(l))} className={ACTION}>
          {copy.open}
        </a>
      ) : null}
      {l.edit ? (
        <a
          href={l.edit.href}
          {...NEW_TAB}
          aria-label={copy.editOf(l.edit.label, whose(l))}
          className={ACTION}
        >
          {l.edit.label}
        </a>
      ) : null}
    </>
  );
}

const visitWords = (visits: number) => visits.toLocaleString("en");

const COLUMNS: DenseColumn<Line>[] = [
  {
    key: "car",
    header: t.car,
    searchText: (l) => `${l.brandName} ${l.name} ${l.marketName}`,
    cell: (l) => (
      <span className="flex min-w-0 flex-col">
        <span className="font-semibold">
          <NameLink name={l.name} href={l.carHref} />
        </span>
        <span className={NOTE}>
          <NameLink name={l.brandName} href={l.brandHref} inLine />
          {` · ${l.marketName}`}
        </span>
      </span>
    ),
  },
  { key: "state", header: t.state, cell: (l) => <State line={l} /> },
  {
    key: "missing",
    header: t.missing,
    cell: (l) => (
      <span className="text-admin-ink-muted flex flex-col">
        {l.missing}
        {l.detail ? <span className="text-xs">{l.detail}</span> : null}
      </span>
    ),
  },
  {
    key: "visits",
    header: t.visits,
    kind: "number",
    cell: (l) =>
      l.visits === null ? (
        copy.dash
      ) : l.visitsHref ? (
        <a
          href={l.visitsHref}
          aria-label={copy.visitsOf(visitWords(l.visits), l.name)}
          className="admin-link inline-flex min-h-11 min-w-11 items-center justify-end"
        >
          {visitWords(l.visits)}
        </a>
      ) : (
        visitWords(l.visits)
      ),
  },
];

export function BrochuresTable({
  lines,
  hasVisits,
  first,
}: {
  lines: Line[];
  hasVisits: boolean;
  first: BrochuresQuery;
}) {
  const [state, setState] = useState<Filter | "">(first.state);
  const brands = [...new Map(lines.map((l) => [l.brand, l.brandName]))].sort((a, b) =>
    a[1].localeCompare(b[1], "en"),
  );
  const [brand, setBrand] = useState(
    brands.some(([slug]) => slug === first.brand) ? first.brand : "",
  );
  return (
    <DenseTable
      title={t.title}
      rows={lines.filter((l) => inFilter(l, state) && (!brand || l.brand === brand))}
      columns={COLUMNS.filter((c) => c.key !== "visits" || hasVisits)}
      rowKey={(l) => l.key}
      rowActions={(l) => <Actions line={l} />}
      pageSize={50}
      empty={t.empty}
      search={{ label: t.search, noMatches: t.empty }}
      filters={
        <>
          <NativeSelect
            label={t.filterState}
            value={state}
            onChange={(e) => setState(e.target.value as Filter | "")}
            options={[
              { value: "", label: t.allStates },
              ...FILTERS.filter((f) => f !== "down" || lines.some((l) => l.state === "down")).map(
                (f) => ({ value: f, label: copy.states[f] }),
              ),
            ]}
          />
          <NativeSelect
            label={t.filterBrand}
            value={brand}
            onChange={(e) => setBrand(e.target.value)}
            options={[
              { value: "", label: t.allBrands },
              ...brands.map(([value, label]) => ({ value, label })),
            ]}
          />
        </>
      }
    />
  );
}
