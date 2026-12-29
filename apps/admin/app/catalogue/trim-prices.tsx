"use client";

import { DenseTable, type DenseColumn } from "@autoverse/ui";
import { carsCopy as copy } from "./copy";

export interface TrimRow {
  id: string;
  name: string;
  /** In words, by market; null when there is none. */
  prices: Record<string, string | null>;
}

/** The car's trims, with a price in each market it is in. */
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
      cell: (r: TrimRow) =>
        r.prices[m.code] ? (
          <span className="font-semibold whitespace-nowrap">{r.prices[m.code]}</span>
        ) : (
          <span className="text-admin-warning">{copy.trims.notSet}</span>
        ),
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
