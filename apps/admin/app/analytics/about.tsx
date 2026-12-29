import Link from "next/link";
import { NameLink } from "../../components/name-link";
import { marketName } from "../../lib/shell/markets";
import { analyticsCopy as copy } from "./copy";
import { analyticsHref, type AnalyticsQuery, type Tab } from "./query";
import type { AnalyticsView } from "./view";

/** What the figures below are about, when that isn't every car: a brand, a car, a market. */
export function About({
  view: { subject, scope, everyMarket, noSuchCar },
  query,
  tab,
}: {
  view: AnalyticsView;
  query: AnalyticsQuery;
  tab?: Tab;
}) {
  return (
    <>
      {subject ? (
        <p className="flex flex-wrap items-center gap-x-3">
          <span>
            {copy.onlyBrand[0]}
            <NameLink name={subject.name} href={subject.href} />
            {copy.onlyBrand[1]}
          </span>
          <Link
            href={analyticsHref(query, {}, tab)}
            prefetch={false}
            className="admin-link inline-flex min-h-11 items-center"
          >
            {copy.showAllBrands}
          </Link>
        </p>
      ) : null}
      {scope.market ? <p>{copy.soldIn(marketName(scope.market))}</p> : null}
      {everyMarket ? <p>{copy.everyMarket[everyMarket]}</p> : null}
      {noSuchCar ? (
        <p role="status" className="text-admin-warning">
          {copy.noSuchCar}
        </p>
      ) : null}
    </>
  );
}
