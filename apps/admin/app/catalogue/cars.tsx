import { Button } from "@autoverse/ui";
import { cookies } from "next/headers";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { ALL_MARKETS, MARKET_COOKIE, readChoice } from "../../lib/shell/market-choice";
import { readMarkets } from "../../lib/shell/markets";
import { CarView } from "./car-view";
import { CarsList } from "./cars-list";
import { configuratorLinks, configuratorOrigin, type ConfiguratorLink } from "./configurator";
import { carsCopy as copy } from "./copy";
import { carsHref, IMPORT_HREF, type CarsQuery } from "./query";
import { readCar, readCars, readLinks, type CarsAnswer, type ReadFailure } from "./read";
import { pricesFrom } from "./words";

// The Cars pages (A12), view only: the list, or one car when the address names one. Each loads behind
// the page's frame, once: nothing is read again until somebody asks. The current admin stays the only
// place cars are changed (D14), and the page says so.

const PANEL = "admin-card border-admin-line text-dense rounded-lg border px-4 py-4";

export function Cars({
  query,
  userId,
  mayImport,
}: {
  query: CarsQuery;
  userId: string;
  mayImport: boolean;
}) {
  return (
    <Suspense
      key={query.car ?? `list ${query.brand}`}
      fallback={
        <p role="status" className={`${PANEL} text-admin-ink-muted`}>
          {query.car ? copy.loadingCar : copy.loading}
        </p>
      }
    >
      {query.car ? (
        <OneCar id={query.car} query={query} />
      ) : (
        <List query={query} userId={userId} mayImport={mayImport} />
      )}
    </Suspense>
  );
}

/** The top bar's market, read as the shell reads it; null for all of them. */
async function chosenMarket(userId: string): Promise<string | null> {
  const markets = await readMarkets(await serverClient(), await requestLogger());
  const choice = readChoice((await cookies()).get(MARKET_COOKIE)?.value, userId, markets);
  return choice === ALL_MARKETS ? null : choice;
}

async function List({
  query,
  userId,
  mayImport,
}: {
  query: CarsQuery;
  userId: string;
  mayImport: boolean;
}) {
  const [supabase, log] = [await serverClient(), await requestLogger()];
  const [read, links, market] = await Promise.all([
    readCars(supabase, log),
    readLinks(supabase, null, log),
    chosenMarket(userId),
  ]);
  if (read.kind !== "ok") return <Failure kind={read.kind} query={query} />;
  const { cars } = read.data;
  const importLink = mayImport ? <ImportLink /> : null;
  if (cars.length === 0) return <Notice {...copy.empty}>{importLink}</Notice>;

  const brands = [...new Map(cars.map((c) => [c.brand_slug, c.brand_name]))].map(
    ([slug, name]) => ({ slug, name }),
  );
  const brand = brands.find((b) => b.slug === query.brand)?.slug ?? null;
  const shown = cars.filter((c) => brand === null || c.brand_slug === brand);
  const published = shown.filter((c) => c.publish_state === "published").length;
  return (
    <>
      <p className="text-admin-ink-muted text-dense">{copy.viewOnly}</p>
      <div className="text-dense flex flex-wrap items-center justify-between gap-x-4">
        <p>{copy.list.counts(shown.length, published)}</p>
        {importLink}
      </div>
      {query.brand && !brand ? (
        <p role="status" className="text-admin-warning text-dense">
          {copy.list.badBrand}
        </p>
      ) : null}
      <CarsList
        key={brand}
        rows={toRows(shown, configuratorLinks(links, configuratorOrigin()), market)}
        brands={brands}
        brand={brand}
      />
    </>
  );
}

function ImportLink() {
  return (
    <Link
      href={IMPORT_HREF}
      prefetch={false}
      className="admin-link flex min-h-11 w-fit items-center"
    >
      {copy.importLink}
    </Link>
  );
}

function toRows(
  cars: CarsAnswer["cars"],
  links: ReadonlyMap<string, ConfiguratorLink[]>,
  market: string | null,
) {
  return cars.map((c) => ({
    id: c.id,
    name_en: c.name_en,
    brand_name: c.brand_name,
    badge_label: c.badge_label,
    year: c.year,
    body_type: c.body_type,
    fuel: c.fuel,
    trims: c.trims,
    publish_state: c.publish_state,
    sale_status: c.sale_status,
    place: c.order_index + 1,
    prices: pricesFrom(c.prices_from, market),
    configurator: links.get(c.id) ?? [],
  }));
}

async function OneCar({ id, query }: { id: string; query: CarsQuery }) {
  const [supabase, log] = [await serverClient(), await requestLogger()];
  const [read, links] = await Promise.all([
    readCar(supabase, id, log),
    readLinks(supabase, id, log),
  ]);
  if (read.kind !== "ok") return <Failure kind={read.kind} query={query} />;
  return (
    <CarView
      car={read.data}
      tab={query.tab}
      brand={query.brand}
      configurator={configuratorLinks(links, configuratorOrigin()).get(id) ?? []}
    />
  );
}

function Notice({
  title,
  sentence,
  children,
}: {
  title: string;
  sentence: string;
  children?: ReactNode;
}) {
  return (
    <section className={`${PANEL} flex flex-col gap-2`}>
      <h2 className="font-semibold">{title}</h2>
      <p className="text-admin-ink-muted">{sentence}</p>
      {children}
    </section>
  );
}

function Failure({ kind, query }: { kind: ReadFailure["kind"]; query: CarsQuery }) {
  if (kind === "missing") return <Notice {...copy.notReady} />;
  const words = {
    refused: copy.refused,
    not_found: copy.notFound,
    failed: query.car ? copy.failedCar : copy.failed,
  }[kind];
  return (
    <div role="alert" className={`${PANEL} flex flex-wrap items-center gap-3`}>
      <p className="text-admin-error me-auto">{words}</p>
      {kind === "failed" ? (
        <Button asChild variant="secondary" className="min-h-11">
          {/* A plain link: a full load, so the read really runs again. */}
          <a href={carsHref(query)}>{copy.retry}</a>
        </Button>
      ) : null}
      {kind === "not_found" ? (
        <Button asChild variant="secondary" className="min-h-11">
          <Link href={carsHref({ brand: query.brand })}>{copy.back}</Link>
        </Button>
      ) : null}
    </div>
  );
}
