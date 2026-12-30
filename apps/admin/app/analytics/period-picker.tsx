import { Button, TextField } from "@autoverse/ui";
import Form from "next/form";
import Link from "../../components/link";
import { FilterGo } from "../../components/filter-go";
import { RefreshButton } from "../../components/overview/refresh-button";
import { analyticsCopy as copy } from "./copy";
import { Opener } from "./parts";
import { analyticsHref, pagesHref, PERIODS, type AnalyticsQuery, type Tab } from "./query";

// The page's period, in its address: links and a GET form, so it works before any script runs.

const PILL = [
  "border-admin-line-strong text-dense inline-flex min-h-11 shrink-0 items-center rounded-full border px-3",
  "focus-visible:outline-admin-focus focus-visible:outline-2 focus-visible:outline-offset-2",
].join(" ");

export function PeriodPicker({
  query,
  tab = "configurators",
  pages,
}: {
  query: AnalyticsQuery;
  tab?: Tab;
  /** The second tab's group of pages, kept when the period changes. */
  pages?: string;
}) {
  const said = {
    dates: copy.badDates,
    range: copy.badRange,
    brand: copy.badBrand,
    car: copy.badCar,
  };
  return (
    <>
      <div className="flex flex-wrap items-start gap-2">
        {/* One line that scrolls sideways on a phone, to the edge of the screen. */}
        <nav
          aria-label={copy.periodLabel}
          className="flex gap-2 max-sm:-mx-4 max-sm:w-screen max-sm:overflow-x-auto max-sm:px-4 max-sm:py-1 sm:flex-wrap"
        >
          {PERIODS.map((key) => (
            <Link
              key={key}
              href={
                pages
                  ? pagesHref({ ...query, key }, query, pages)
                  : analyticsHref({ ...query, key }, query, tab)
              }
              prefetch={false}
              aria-current={key === query.key ? "true" : undefined}
              className={`${PILL} ${key === query.key ? "bg-admin-ink text-admin-panel font-semibold" : "text-admin-ink-muted hover:text-admin-ink"}`}
            >
              {copy.periods[key]}
            </Link>
          ))}
        </nav>
        {/* On a phone it stands beside "Other dates", on the line below. */}
        <div className="ms-auto max-sm:order-1">
          <RefreshButton />
        </div>
        <details
          className="group max-sm:open:w-full sm:w-full"
          open={query.key === "custom" || undefined}
        >
          <summary className="text-admin-ink-muted hover:text-admin-ink focus-visible:outline-admin-focus text-dense inline-flex min-h-11 cursor-pointer items-center rounded-sm font-semibold focus-visible:outline-2">
            <Opener>{copy.custom}</Opener>
          </summary>
          <Form
            action="/analytics"
            aria-label={copy.custom}
            className="admin-card border-admin-line mt-2 flex flex-wrap items-end gap-3 rounded-lg border px-4 py-4"
          >
            <TextField
              className="max-sm:w-full"
              label={copy.from}
              type="date"
              name="from"
              defaultValue={query.from}
              required
            />
            <TextField
              className="max-sm:w-full"
              label={copy.to}
              type="date"
              name="to"
              defaultValue={query.to}
              required
            />
            {query.brand ? <input type="hidden" name="brand" value={query.brand} /> : null}
            {query.car ? <input type="hidden" name="car" value={query.car} /> : null}
            {tab === "visits" ? <input type="hidden" name="tab" value={tab} /> : null}
            {pages && query.market ? (
              <input type="hidden" name="market" value={query.market} />
            ) : null}
            {pages ? <input type="hidden" name="pages" value={pages} /> : null}
            <FilterGo values={{ from: query.from, to: query.to }}>
              <Button type="submit" className="h-12">
                {copy.show}
              </Button>
            </FilterGo>
          </Form>
        </details>
      </div>
      {query.problems.length > 0 ? (
        <p role="status" className="text-admin-warning text-dense">
          {query.problems.map((p) => said[p]).join(" ")}
        </p>
      ) : null}
    </>
  );
}
