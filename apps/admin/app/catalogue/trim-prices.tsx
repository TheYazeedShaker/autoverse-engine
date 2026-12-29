"use client";

import { DenseTable, type DenseColumn } from "@autoverse/ui";
import { carsCopy as copy } from "./copy";
import { NotOfficial } from "./view-parts";
import type { ShownPrice } from "./words";

export interface SourcedPrice extends ShownPrice {
  /** The page it was seen on, and when; null when nobody recorded one. */
  source: { href: string; host: string; seen: string | null } | null;
}

export interface TrimRow {
  id: string;
  name: string;
  /** By market; null when there is none. */
  prices: Record<string, SourcedPrice | null>;
}

/** The car's trims, with a price in each market it is in, and where a price came from. */
export function TrimPrices({
  trims,
  markets,
}: {
  trims: TrimRow[];
  markets: { code: string; name: string }[];
}) {
  const columns: DenseColumn<TrimRow>[] = [
    { key: "trim", header: copy.overview.trim, cell: (r) => r.name },
    ...markets.map((m) => ({
      key: m.code,
      header: m.name,
      kind: "number" as const,
      cell: (r: TrimRow) => {
        const price = r.prices[m.code];
        if (!price) return <span className="text-admin-warning">{copy.trims.notSet}</span>;
        const { source } = price;
        return (
          <span className="inline-flex flex-col items-end">
            <span className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
              <span className="font-semibold whitespace-nowrap">{price.text}</span>
              {price.official ? null : <NotOfficial />}
            </span>
            {source ? (
              <span className="text-admin-ink-muted flex flex-wrap items-center justify-end gap-x-2 text-xs">
                {source.seen ? copy.source.seen(source.seen) : null}
                <a
                  href={source.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={copy.source.linkOf(source.host, r.name, m.name)}
                  className="admin-link inline-flex min-h-11 min-w-11 items-center justify-end"
                >
                  {copy.source.link(source.host)}
                </a>
              </span>
            ) : null}
          </span>
        );
      },
    })),
  ];
  return (
    <DenseTable
      title={copy.overview.trims}
      footer="paged"
      pageSize={50}
      rows={trims}
      columns={columns}
      rowKey={(r) => r.id}
      empty={copy.trims.empty}
    />
  );
}
