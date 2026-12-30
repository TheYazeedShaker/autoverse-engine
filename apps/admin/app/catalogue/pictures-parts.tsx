"use client";

import { KpiCard } from "@autoverse/ui";
import { Badge } from "../leads/badge";
import { CarsTable } from "./cars-browser";
import { carsCopy as copy } from "./copy";
import type { CatalogueCar, Side } from "./groups";
import { protectedOf, withPictures, type LaterPictures } from "./pictures";
import { carsHref, NEEDS } from "./query";
import { useLater, type PicturesPromise } from "./use-later";
import { CurrentAdminLink, LineList, Panel, Quiet, type ListLine } from "./view-parts";
import { day } from "./words";

// The parts of the Catalogue that say whether pictures are protected. Each is on the page at once and
// fills in when today's server has answered, in place, so nothing a person has focused is replaced.

const p = copy.pictures;

/** "n of m" of a brand's configurators. */
export function ProtectedCard({ sides, later }: { sides: Side[]; later: PicturesPromise }) {
  const pictures = useLater(later);
  if (!later || sides.length === 0) return null;
  const count = protectedOf(sides, pictures);
  if (!count)
    return (
      <KpiCard label={p.figure} value={copy.none} meta={pictures ? p.states.unknown : p.asking} />
    );
  return (
    <KpiCard
      label={p.figure}
      value={copy.figures.of(count.done, sides.length)}
      tone={count.undone > 0 ? "warning" : count.unknown > 0 ? undefined : "success"}
      meta={
        count.undone > 0
          ? p.left(count.undone)
          : count.unknown > 0
            ? p.unknown(count.unknown)
            : p.allDone
      }
    />
  );
}

/** A brand's own cars, each marked when its pictures aren't protected. */
export function BrandCars({
  later,
  cars,
  ...table
}: {
  later: PicturesPromise;
  title: string;
  cars: CatalogueCar[];
  hasUsage: boolean;
}) {
  return <CarsTable {...table} cars={withPictures(cars, useLater(later))} bars />;
}

export function BrandNeeds({
  name,
  cars,
  later,
}: {
  name: string;
  cars: CatalogueCar[];
  later: PicturesPromise;
}) {
  const all = withPictures(cars, useLater(later));
  return (
    <LineList
      title={copy.needs.title}
      empty={copy.needs.nothing}
      lines={NEEDS.flatMap((need) => {
        const count = all.filter((c) => c.needs.includes(need)).length;
        return count > 0
          ? [
              {
                key: need,
                count,
                label: copy.needs.ofBrand[need],
                href: carsHref({ need, q: name }),
              },
            ]
          : [];
      })}
    />
  );
}

/** What one car lacks: what the page knew, then each market whose pictures aren't protected. */
export function CarNeeds({
  sides,
  lines,
  later,
}: {
  sides: Side[];
  lines: ListLine[];
  later: PicturesPromise;
}) {
  const pictures = useLater(later);
  const more =
    pictures?.kind === "ok"
      ? sides
          .filter((s) => pictures.sides[s.key]?.protected === false)
          .map((s) => ({
            key: `pictures ${s.key}`,
            label: copy.needs.ofCar.unprotected(sides.length > 1 ? s.marketName : null),
            ...(pictures.change ? { href: pictures.change, outside: true } : {}),
          }))
      : [];
  return (
    <LineList title={copy.needs.title} lines={[...lines, ...more]} empty={copy.needs.nothing} />
  );
}

/** One car's protection, a card for each market. Never a key. */
export function Protection({ sides, later }: { sides: Side[]; later: PicturesPromise }) {
  const pictures = useLater(later);
  if (!later || sides.length === 0) return null;
  const ok = pictures?.kind === "ok" ? pictures : null;
  return (
    <Panel title={p.title}>
      {pictures && pictures.kind !== "ok" ? (
        <p role="status" className="text-admin-ink-muted">
          {p.why[pictures.kind]}
        </p>
      ) : null}
      <ul className="grid gap-3 sm:grid-cols-2">
        {sides.map((s) => (
          <OneSide key={s.key} side={s} pictures={pictures} />
        ))}
      </ul>
      {ok && !ok.keyDates ? <Quiet>{p.noKeyDates}</Quiet> : null}
      {ok?.change ? (
        <div>
          <CurrentAdminLink href={ok.change}>{p.change}</CurrentAdminLink>
        </div>
      ) : null}
    </Panel>
  );
}

function OneSide({ side, pictures }: { side: Side; pictures: LaterPictures }) {
  const known = pictures?.kind === "ok" ? pictures.sides[side.key] : undefined;
  const why = known
    ? [known.reason && p.reasons[known.reason], known.needsRetry && known.protected && p.retry]
        .filter(Boolean)
        .join(". ")
    : pictures?.kind === "ok"
      ? p.gone
      : "";
  const facts = known && [
    { label: p.version, value: known.keyVersion === null ? copy.none : String(known.keyVersion) },
    { label: p.made, value: known.keyMadeAt ? day(known.keyMadeAt) : copy.none },
    { label: p.at, value: known.picturesAt ? day(known.picturesAt) : copy.none },
  ];
  return (
    <li className="border-admin-line flex min-w-0 flex-col gap-2 rounded-md border px-3 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <b className="font-semibold">{side.marketName}</b>
        {known ? (
          <Badge tone={known.protected ? "success" : "warning"}>
            {known.protected ? p.states.protected : p.states.not}
          </Badge>
        ) : (
          <Badge tone="neutral">{pictures ? p.states.unknown : p.asking}</Badge>
        )}
      </div>
      {why ? <p className="text-admin-ink-muted">{why}</p> : null}
      {facts ? (
        <dl className="flex flex-col gap-1">
          {facts.map((f) => (
            <div key={f.label} className="flex justify-between gap-3">
              <dt className="text-admin-ink-muted">{f.label}</dt>
              <dd className="tabular-nums">{f.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </li>
  );
}
