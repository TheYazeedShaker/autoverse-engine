import type { ReactNode } from "react";
import { CELL, HEAD, NUMBER } from "../app/analytics/parts";

// What the pages about one record (a client, an invoice) are made of: facts in a grid, and short tables.

export function Facts({ children }: { children: ReactNode }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 px-4 py-4 sm:grid-cols-2 lg:grid-cols-4">{children}</dl>
  );
}

export function Fact({
  label,
  wide,
  children,
}: {
  label: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`min-w-0 ${wide ? "col-span-full" : ""}`}>
      <dt className="text-admin-ink-muted text-xs">{label}</dt>
      <dd className="break-words whitespace-pre-line">{children}</dd>
    </div>
  );
}

/** A table from tablet up; on a phone each row is its own small list, so nothing scrolls sideways. */
export function Rows({
  caption,
  columns,
  rows,
}: {
  caption: string;
  columns: { header: string; number?: boolean }[];
  rows: { key: string | number; cells: ReactNode[] }[];
}) {
  return (
    <>
      <table className="hidden w-full border-collapse md:table">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-admin-line border-b">
            {columns.map((c) => (
              <th
                key={c.header}
                scope="col"
                className={`${HEAD} ${c.number ? "text-end" : "text-start"}`}
              >
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="border-admin-line border-b last:border-b-0">
              {r.cells.map((cell, i) =>
                i === 0 ? (
                  <th key={i} scope="row" className={`${CELL} text-start font-semibold`}>
                    {cell}
                  </th>
                ) : (
                  <td key={i} className={`${CELL} ${columns[i]?.number ? NUMBER : ""}`}>
                    {cell}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <ul aria-label={caption} className="md:hidden">
        {rows.map((r) => (
          <li key={r.key} className="border-admin-line border-b px-4 py-3 last:border-b-0">
            <dl className="flex flex-col gap-1">
              {r.cells.map((cell, i) => (
                <div key={i} className="flex items-baseline justify-between gap-3">
                  <dt className={i === 0 ? "sr-only" : "text-admin-ink-muted shrink-0 text-xs"}>
                    {columns[i]?.header}
                  </dt>
                  <dd className={`min-w-0 break-words ${i === 0 ? "font-semibold" : "text-end"}`}>
                    {cell}
                  </dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
}
