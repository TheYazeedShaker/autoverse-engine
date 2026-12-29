"use client";

import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { useId, useMemo, useState, type ReactNode } from "react";
import { cn } from "../../cn";
import { Icon } from "../Icon";

// DenseTable — the admin's list of records (A3b). One panel: a title and the controls that filter it
// at its top (search, plus the page's own filters), then the rows, then "Showing 1–20 of N" and the
// page buttons. Text columns sit left and number columns right, in tabular figures; row actions are
// the last column, on the right. The header row sticks under the page's top bar (--av-sticky-top).
//
// Below 768 px the rows become compact cards (each column's name beside its value), so nothing ever
// scrolls sideways. The table and the cards are two renderings of the same rows; CSS shows one, and
// the hidden one is display:none, so assistive technology meets only the one on screen.
//
// Paging and search are in the browser, over the rows it is given: for lists a page loads whole. A
// list too long for that pages on the server, with its own controls.
//
// It is a client component whose columns are functions, so a server page can't hand it columns
// directly: the page reads the rows on the server and passes them to a small client component of
// its own that declares the columns and renders DenseTable. Cells and row actions render twice (the
// table and the cards), so they carry no ids and keep no state of their own.

export interface DenseColumn<Row> {
  /** Unique among the columns. */
  key: string;
  header: string;
  /** "text" sits left; "number" sits right in tabular figures. Default "text". */
  kind?: "text" | "number";
  cell: (row: Row) => ReactNode;
  /** What search matches for this column. Columns without it aren't searched. */
  searchText?: (row: Row) => string;
}

export interface DenseTableLabels {
  /** "Showing 1–20 of 43". */
  showing: (from: number, to: number, total: number) => string;
  previous: string;
  next: string;
  /** The row actions column's header (visually hidden). */
  actions: string;
}

export const DENSE_TABLE_LABELS: DenseTableLabels = {
  showing: (from, to, total) => `Showing ${from}–${to} of ${total}`,
  previous: "Previous page",
  next: "Next page",
  actions: "Actions",
};

export interface DenseTableProps<Row> {
  /** The list's name: the panel's heading and the table's caption. */
  title: string;
  /** Keep the title for assistive technology only, where the heading above the table already says it. */
  titleHidden?: boolean;
  rows: readonly Row[];
  columns: readonly DenseColumn<Row>[];
  rowKey: (row: Row) => string;
  /** The one line shown when there are no rows. */
  empty: string;
  /** A search box at the top. `noMatches` is the one line shown when nothing matches. */
  search?: { label: string; noMatches: string };
  /** The page's own filters for this list, shown at its top beside the search. */
  filters?: ReactNode;
  /** Buttons or links for one row, on its right. */
  rowActions?: (row: Row) => ReactNode;
  /** Rows per page. Default 20. */
  pageSize?: number;
  /** "paged" leaves out "Showing 1–3 of 3" while every row is on the page. Default "always". */
  footer?: "always" | "paged";
  labels?: Partial<DenseTableLabels>;
  className?: string;
}

export function DenseTable<Row>({
  title,
  titleHidden = false,
  rows,
  columns,
  rowKey,
  empty,
  search,
  filters,
  rowActions,
  pageSize = 20,
  footer = "always",
  labels: labelOverrides,
  className,
}: DenseTableProps<Row>) {
  const labels = { ...DENSE_TABLE_LABELS, ...labelOverrides };
  const headingId = useId();
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);

  const matching = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    if (!needle) return rows;
    const searched = columns.filter((c) => c.searchText);
    return rows.filter((row) =>
      searched.some((c) => c.searchText!(row).toLocaleLowerCase().includes(needle)),
    );
  }, [rows, columns, query]);

  const pages = Math.max(1, Math.ceil(matching.length / pageSize));
  const current = Math.min(page, pages - 1);
  const start = current * pageSize;
  const shown = matching.slice(start, start + pageSize);
  const emptyLine = rows.length === 0 ? empty : matching.length === 0 ? search?.noMatches : null;

  const align = (c: DenseColumn<Row>) =>
    c.kind === "number" ? "text-end tabular-nums" : "text-start";

  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        "border-admin-line bg-admin-panel text-admin-ink flex flex-col rounded-lg border",
        className,
      )}
    >
      <div
        className={cn(
          "flex flex-wrap items-center gap-3",
          titleHidden && !search && !filters ? null : "px-4 py-3",
        )}
      >
        <h2 id={headingId} className={titleHidden ? "sr-only" : "text-dense me-auto font-semibold"}>
          {title}
        </h2>
        {search ? (
          <label className="border-admin-line-strong focus-within:outline-admin-focus flex min-h-11 w-full items-center gap-2 rounded-md border px-3 focus-within:outline-2 focus-within:outline-offset-2 sm:w-64">
            <Icon icon={Search} size="sm" className="text-admin-ink-muted shrink-0" />
            <span className="sr-only">{search.label}</span>
            <input
              type="search"
              value={query}
              placeholder={search.label}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
              className="text-dense placeholder:text-admin-ink-muted min-w-0 flex-1 bg-transparent outline-none"
            />
          </label>
        ) : null}
        {filters}
      </div>

      {emptyLine ? (
        <p className="border-admin-line text-admin-ink-muted text-dense border-t px-4 py-4">
          {emptyLine}
        </p>
      ) : (
        <>
          <table className="text-dense hidden w-full border-collapse md:table">
            <caption className="sr-only">{title}</caption>
            <thead>
              <tr>
                {columns.map((c) => (
                  <th
                    key={c.key}
                    scope="col"
                    className={cn(
                      "bg-admin-panel border-admin-line text-admin-ink-muted sticky top-[var(--av-sticky-top,0)] z-10 border-y px-4 py-2 text-xs font-semibold tracking-wide uppercase",
                      align(c),
                    )}
                  >
                    {c.header}
                  </th>
                ))}
                {rowActions ? (
                  <th
                    scope="col"
                    className="bg-admin-panel border-admin-line sticky top-[var(--av-sticky-top,0)] z-10 border-y px-4 py-2"
                  >
                    <span className="sr-only">{labels.actions}</span>
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => (
                <tr key={rowKey(row)} className="border-admin-line border-b last:border-b-0">
                  {columns.map((c, i) =>
                    i === 0 ? (
                      <th
                        key={c.key}
                        scope="row"
                        className={cn("px-4 py-2 font-semibold", align(c))}
                      >
                        {c.cell(row)}
                      </th>
                    ) : (
                      <td key={c.key} className={cn("px-4 py-2", align(c))}>
                        {c.cell(row)}
                      </td>
                    ),
                  )}
                  {rowActions ? (
                    <td className="px-4 py-1 text-end">
                      <div className="flex justify-end gap-2">{rowActions(row)}</div>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>

          <ul aria-label={title} className="border-admin-line flex flex-col border-t md:hidden">
            {shown.map((row) => (
              <li
                key={rowKey(row)}
                className="border-admin-line flex flex-col gap-2 border-b px-4 py-3 last:border-b-0"
              >
                <dl className="text-dense flex flex-col gap-1">
                  {columns.map((c, i) => (
                    <div key={c.key} className="flex items-baseline justify-between gap-3">
                      <dt className={i === 0 ? "sr-only" : "text-admin-ink-muted text-xs"}>
                        {c.header}
                      </dt>
                      <dd
                        className={cn(
                          "min-w-0 break-words",
                          i === 0 ? "font-semibold" : "text-end",
                          c.kind === "number" && "tabular-nums",
                        )}
                      >
                        {c.cell(row)}
                      </dd>
                    </div>
                  ))}
                </dl>
                {rowActions ? (
                  <div className="flex flex-wrap justify-end gap-2">{rowActions(row)}</div>
                ) : null}
              </li>
            ))}
          </ul>

          {footer === "always" || pages > 1 ? (
            <div className="border-admin-line flex flex-wrap items-center gap-3 border-t px-4 py-2">
              <p
                aria-live="polite"
                className="text-admin-ink-muted text-dense me-auto tabular-nums"
              >
                {labels.showing(start + 1, start + shown.length, matching.length)}
              </p>
              {pages > 1 ? (
                <div className="flex gap-2">
                  <PageButton
                    label={labels.previous}
                    disabled={current === 0}
                    onClick={() => setPage(current - 1)}
                  >
                    <Icon icon={ChevronLeft} size="sm" className="rtl:-scale-x-100" />
                  </PageButton>
                  <PageButton
                    label={labels.next}
                    disabled={current >= pages - 1}
                    onClick={() => setPage(current + 1)}
                  >
                    <Icon icon={ChevronRight} size="sm" className="rtl:-scale-x-100" />
                  </PageButton>
                </div>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

function PageButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "border-admin-line-strong hover:bg-admin-well flex size-11 items-center justify-center rounded-md border",
        "focus-visible:outline-admin-focus focus-visible:outline-2 focus-visible:outline-offset-2",
        "transition-colors motion-reduce:transition-none disabled:opacity-40",
      )}
    >
      {children}
    </button>
  );
}
