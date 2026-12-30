"use client";

import {
  CarImageFrame,
  DenseTable,
  DisclosureCard,
  Icon,
  SegmentedToggle,
  type DenseColumn,
} from "@autoverse/ui";
import { Search } from "lucide-react";
import Link from "../../components/link";
import { useMemo, useState } from "react";
import { CarPicture } from "../../components/car-picture";
import { Badge } from "../leads/badge";
import { NativeSelect } from "../leads/inbox/native-select";
import { carsCopy as copy } from "./copy";
import { groupByBrand, marketCodes, type BrandGroup, type CatalogueCar, type Sort } from "./groups";
import { NEEDS, carsHref, type Need } from "./query";
import { useLater, type PicturesPromise } from "./use-later";
import { withPictures } from "./pictures";
import { CarBadges, NotOfficial, PicturesMark } from "./view-parts";
import { monogram, num } from "./words";

// The Cars tab: what still needs work, the search, the order, and the brands as sections that open and
// close, each with its cars as cards or a table. The page gives it every car of the chosen market, so
// nothing here asks the server again.

const b = copy.browse;
/** This many brands start open: the most used ones. */
const OPEN_AT_FIRST = 2;

export interface CarsBrowserProps {
  cars: CatalogueCar[];
  /** Each brand's links to its client, analytics and leads, by its slug. */
  links: Record<string, { label: string; href: string }[]>;
  /** What the person's reads can say is missing. */
  needs: Need[];
  hasUsage: boolean;
  need: Need | null;
  q: string;
  /** Whether the pictures are protected, when it is known; null when this person isn't shown it. */
  later: PicturesPromise;
}

export function CarsBrowser({
  cars: plain,
  links,
  needs,
  hasUsage,
  later,
  ...first
}: CarsBrowserProps) {
  const pictures = useLater(later);
  const cars = useMemo(() => withPictures(plain, pictures), [plain, pictures]);
  const asking = later !== null && pictures === null;
  const unknown = pictures && pictures.kind !== "ok" ? pictures.kind : null;
  const [picked, setNeed] = useState<Need | null>(first.need);
  // Nobody can filter by what isn't known, so then every car is shown, and a line says why.
  const need = picked === "unprotected" && (!later || unknown) ? null : picked;
  const waiting = need === "unprotected" && asking;
  const [q, setQ] = useState(first.q);
  const [sort, setSort] = useState<Sort>(hasUsage ? "used" : "name");
  const [view, setView] = useState("cards");
  const [open, setOpen] = useState<ReadonlySet<string>>(
    () =>
      new Set(
        groupByBrand(plain, hasUsage ? "used" : "name")
          .slice(0, OPEN_AT_FIRST)
          .map((g) => g.slug),
      ),
  );
  // While searching or filtering every section is open, so nothing found is hidden; closing one then
  // lasts until the search changes.
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());

  const needle = q.trim().toLocaleLowerCase();
  const finding = Boolean(needle || need);
  const shown = useMemo(
    () =>
      cars.filter(
        (c) =>
          (!need || c.needs.includes(need)) &&
          (!needle ||
            [c.brandName, c.name, ...(c.clients ?? []).map((x) => x.name)]
              .join(" ")
              .toLocaleLowerCase()
              .includes(needle)),
      ),
    [cars, need, needle],
  );
  const groups = useMemo(() => groupByBrand(shown, sort), [shown, sort]);
  const isOpen = (slug: string) => (finding ? !closed.has(slug) : open.has(slug));
  const allOpen = groups.length > 0 && groups.every((g) => isOpen(g.slug));

  const setMany = (slugs: readonly string[], to: boolean) => {
    const [set, keep] = finding ? [setClosed, !to] : [setOpen, to];
    set((was) => {
      const next = new Set(was);
      for (const slug of slugs) {
        if (keep) next.add(slug);
        else next.delete(slug);
      }
      return next;
    });
  };
  const search = (text: string) => {
    setQ(text);
    setClosed(new Set());
  };

  return (
    <>
      <section
        aria-labelledby="needs-work"
        className="admin-card border-admin-line text-dense flex flex-col gap-2 rounded-lg border px-4 py-3"
      >
        <div className="flex flex-wrap items-baseline gap-x-2">
          <h2 id="needs-work" className="font-semibold">
            {copy.needs.title}
          </h2>
          <span className="text-admin-ink-muted">{copy.needs.pick}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {NEEDS.filter((n) => needs.includes(n) || (n === "unprotected" && later && !unknown)).map(
            (n) => (
              <button
                key={n}
                type="button"
                aria-pressed={need === n}
                onClick={() => {
                  setNeed(need === n ? null : n);
                  setClosed(new Set());
                }}
                className="border-admin-line-strong aria-pressed:bg-admin-ink aria-pressed:text-admin-panel hover:not-aria-pressed:bg-admin-well focus-visible:outline-admin-focus flex min-h-11 items-center gap-2 rounded-full border px-4 focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                <b className="font-bold tabular-nums">
                  {n === "unprotected" && asking
                    ? "…"
                    : num(cars.filter((c) => c.needs.includes(n)).length)}
                </b>
                {copy.needs.labels[n]}
              </button>
            ),
          )}
        </div>
        {unknown ? (
          <p role="status" className="text-admin-ink-muted">
            {copy.pictures.why[unknown]}
            {picked === "unprotected" ? ` ${copy.pictures.everyCar}` : ""}
          </p>
        ) : null}
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <label className="admin-card border-admin-line-strong focus-within:outline-admin-focus flex min-h-11 min-w-0 flex-1 basis-60 items-center gap-2 rounded-md border px-3 focus-within:outline-2 focus-within:outline-offset-2">
          <Icon icon={Search} size="sm" className="text-admin-ink-muted shrink-0" />
          <span className="sr-only">{b.search}</span>
          <input
            type="search"
            value={q}
            placeholder={b.search}
            onChange={(e) => search(e.target.value)}
            className="text-dense placeholder:text-admin-ink-muted min-h-11 min-w-0 flex-1 bg-transparent outline-none"
          />
        </label>
        <NativeSelect
          label={b.sort}
          value={sort}
          onChange={(e) => setSort(e.target.value as Sort)}
          options={(["used", "name", "work"] as const)
            .filter((s) => s !== "used" || hasUsage)
            .map((s) => ({ value: s, label: b.sorts[s] }))}
        />
        <SegmentedToggle
          label={b.view}
          size="touch"
          className="admin-card"
          value={view}
          onValueChange={setView}
          options={[
            { value: "cards", label: b.cards },
            { value: "table", label: b.table },
          ]}
        />
        <button
          type="button"
          onClick={() =>
            setMany(
              groups.map((g) => g.slug),
              !allOpen,
            )
          }
          className="admin-card border-admin-line-strong hover:bg-admin-well text-dense focus-visible:outline-admin-focus min-h-11 rounded-md border px-3 focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {allOpen ? b.closeAll : b.openAll}
        </button>
      </div>

      <p role="status" className="text-admin-ink-muted text-dense">
        {waiting ? copy.pictures.askingAll : b.result(shown.length, cars.length)}
        {need && !waiting ? ` · ${copy.needs.labels[need].toLowerCase()}` : ""}
      </p>

      {waiting ? null : groups.length === 0 ? (
        <p className="admin-card border-admin-line text-dense rounded-lg border px-4 py-4">
          {b.none}
        </p>
      ) : (
        groups.map((g) => (
          <DisclosureCard
            key={g.slug}
            title={g.name}
            mark={monogram(g.name)}
            summary={summaryOf(g)}
            open={isOpen(g.slug)}
            onOpenChange={(to) => setMany([g.slug], to)}
            actions={
              <>
                {(links[g.slug] ?? []).map((l) => (
                  <Link
                    key={l.href}
                    href={l.href}
                    prefetch={false}
                    className="admin-link inline-flex min-h-11 min-w-11 items-center"
                  >
                    {l.label}
                  </Link>
                ))}
                <Link
                  href={carsHref({ brand: g.slug })}
                  prefetch={false}
                  aria-label={`${copy.car.openBrand}: ${g.name}`}
                  className="border-admin-line-strong hover:bg-admin-well focus-visible:outline-admin-focus inline-flex min-h-11 items-center rounded-full border px-4 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  {copy.car.openBrand}
                </Link>
              </>
            }
          >
            {view === "table" ? (
              <CarsTable title={g.name} titleHidden cars={g.cars} hasUsage={hasUsage} />
            ) : (
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15.5rem),1fr))] gap-4 p-4">
                {g.cars.map((c) => (
                  <CarCard key={c.id} car={c} />
                ))}
              </ul>
            )}
          </DisclosureCard>
        ))
      )}
    </>
  );
}

function summaryOf(g: BrandGroup): string {
  const markets = [...new Set(g.cars.flatMap((c) => c.sides.flatMap((s) => s.markets)))];
  return [
    markets.join(", "),
    copy.car.cars(g.cars.length),
    g.used === null ? null : copy.car.used(num(g.used)),
  ]
    .filter(Boolean)
    .join(" · ");
}

const NoPrice = () => <span className="text-admin-warning">{copy.trims.notSet}</span>;

function Prices({ car }: { car: CatalogueCar }) {
  if (car.prices.length === 0) return <NoPrice />;
  return (
    <span className="flex flex-col text-end font-semibold">
      {car.prices.map((p) => (
        <span key={p.text} className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
          <span className="whitespace-nowrap">{p.text}</span>
          {p.official ? null : <NotOfficial />}
        </span>
      ))}
    </span>
  );
}

const CARD_LINK =
  "hover:bg-admin-well focus-visible:outline-admin-focus flex min-h-11 flex-1 items-center justify-center px-2 focus-visible:outline-2 focus-visible:-outline-offset-2";

function CarCard({ car }: { car: CatalogueCar }) {
  const c = copy.car;
  const links = car.sides.filter((s) => s.href);
  const picture = car.picture;
  return (
    <li className="border-admin-line flex min-w-0 flex-col rounded-lg border">
      {picture === undefined ? (
        <div className="bg-admin-page rounded-t-lg px-4 py-3">
          <CarImageFrame
            view="side"
            image={null}
            placeholder="shape"
            placeholderLabel={c.side(car.name)}
          />
        </div>
      ) : (
        <CarPicture
          src={picture}
          cars={car.sides}
          label={c.side(car.name)}
          className="rounded-t-lg"
        />
      )}
      <div className="flex flex-1 flex-col gap-2 px-4 py-3">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="min-w-0 text-base font-semibold break-words">{car.name}</h3>
          <span className="text-admin-ink-muted text-xs font-semibold whitespace-nowrap">
            {marketCodes(car)}
          </span>
        </div>
        <span className="text-admin-ink-muted">
          {[
            copy.trims.count(car.trims),
            car.colours === null ? null : copy.colours(car.colours),
            car.interiors === null ? null : copy.interiors(car.interiors),
            car.badge_label,
            car.year,
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
        <div className="border-admin-line flex items-start justify-between gap-2 border-t pt-2">
          <span className="tabular-nums">{car.used === null ? null : c.used(num(car.used))}</span>
          <Prices car={car} />
        </div>
        <span className="flex flex-wrap gap-1.5">
          <CarBadges car={car} />
          <PicturesMark car={car} />
          {car.sides.map(({ key, markets, health }) =>
            health ? (
              <Badge
                key={key}
                tone={
                  health === "working" ? "success" : health === "failing" ? "warning" : "neutral"
                }
              >
                {c.health(health, car.sides.length > 1 ? markets.join(", ") || null : null)}
              </Badge>
            ) : null,
          )}
          {car.showroom ? (
            <Badge tone={car.showroom.length > 0 ? "success" : "neutral"}>
              {car.showroom.length > 0
                ? copy.showroom.in(car.showroom.join(", "))
                : copy.showroom.out}
            </Badge>
          ) : null}
        </span>
      </div>
      <div className="border-admin-line divide-admin-line flex divide-x border-t">
        <Link
          href={carsHref({ car: car.id })}
          prefetch={false}
          aria-label={`${c.openCar}: ${car.name}`}
          className={`${CARD_LINK} font-semibold`}
        >
          {c.openCar}
        </Link>
        {links.map((s) => (
          <a
            key={s.key}
            href={s.href ?? undefined}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={copy.openOf(car.name, links.length > 1 ? s.marketName : null)}
            className={CARD_LINK}
          >
            {links.length > 1 ? `${s.markets.join(", ") || s.marketName} ↗` : `${c.configurator} ↗`}
          </a>
        ))}
      </div>
    </li>
  );
}

/** Cars as rows: a brand's section in the table view, and the brand's own page (with bars). */
export function CarsTable({
  title,
  titleHidden = false,
  cars,
  hasUsage,
  bars = false,
}: {
  title: string;
  titleHidden?: boolean;
  cars: readonly CatalogueCar[];
  hasUsage: boolean;
  bars?: boolean;
}) {
  const c = copy.car.columns;
  const most = Math.max(1, ...cars.map((x) => x.used ?? 0));
  const pictured = cars.some((x) => x.picture !== undefined);
  const columns: DenseColumn<CatalogueCar>[] = [
    {
      key: "car",
      header: c.car,
      cell: (r) => (
        <Link
          href={carsHref({ car: r.id })}
          prefetch={false}
          className="admin-link inline-flex min-h-11 min-w-11 items-center gap-3 break-words"
        >
          {pictured ? (
            // The name beside it says which car it is.
            <span aria-hidden="true" className="w-16 shrink-0">
              <CarPicture src={r.picture ?? null} cars={r.sides} label="" className="rounded-md" />
            </span>
          ) : null}
          {r.name}
        </Link>
      ),
    },
    {
      key: "market",
      header: c.market,
      cell: (r) => <span className="text-admin-ink-muted">{marketCodes(r) || copy.none}</span>,
    },
    { key: "trims", header: c.trims, kind: "number", cell: (r) => r.trims },
    ...(hasUsage
      ? [
          {
            key: "used",
            header: c.used,
            kind: "number" as const,
            cell: (r: CatalogueCar) => (
              <span className="flex items-center justify-end gap-3">
                {bars && r.used !== null ? (
                  <span
                    aria-hidden="true"
                    className="bg-admin-well hidden h-2 w-24 overflow-hidden rounded-full lg:block"
                  >
                    <span
                      className="bg-admin-ink-muted block h-2 rounded-full"
                      style={{ width: `${(100 * r.used) / most}%` }}
                    />
                  </span>
                ) : null}
                {r.used === null ? copy.none : num(r.used)}
              </span>
            ),
          },
        ]
      : []),
    { key: "price", header: c.price, kind: "number", cell: (r) => <Prices car={r} /> },
    {
      key: "state",
      header: c.state,
      cell: (r) => (
        <span className="inline-flex flex-wrap items-center gap-1.5">
          <CarBadges car={r} />
          <PicturesMark car={r} />
        </span>
      ),
    },
  ];
  return (
    <DenseTable
      title={title}
      titleHidden={titleHidden}
      footer="paged"
      pageSize={50}
      rows={cars}
      columns={columns}
      rowKey={(r) => r.id}
      empty={copy.browse.none}
      className={titleHidden ? "border-0" : undefined}
    />
  );
}
