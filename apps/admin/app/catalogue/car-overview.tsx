import { Button, CarImageFrame, CopyButton } from "@autoverse/ui";
import { CarPicture, PictureFrame } from "../../components/car-picture";
import type { ReactNode } from "react";
import { marketName } from "../../lib/shell/markets";
import type { Brochure } from "./brochures";
import { currentAdmin } from "./configurator";
import { carsCopy as copy } from "./copy";
import { brandSides, type CatalogueCar } from "./groups";
import type { Catalogue } from "./load";
import { goTo } from "./model";
import { CarNeeds, Protection } from "./pictures-parts";
import { CAR_PARTS, carsHref } from "./query";
import type { CarAnswer } from "./read";
import { TrimPrices } from "./trim-prices";
import {
  CarBadges,
  CurrentAdminLink,
  LineList,
  Panel,
  Quiet,
  SwatchChip,
  type ListLine,
} from "./view-parts";
import { list, num, sourced } from "./words";

// One car at a glance: how much it is used, where it is, its prices, its colours, the links to give a
// client, what is still missing, and where to go next.

const o = copy.overview;
const h = copy.handOut;

interface Props {
  record: CarAnswer;
  car: CatalogueCar;
  catalogue: Catalogue;
}

export function CarOverview({
  record,
  car,
  catalogue,
  markets,
  prices,
}: Props & {
  /** Its markets, to change. */
  markets: ReactNode;
  /** Its prices, to change, or the table given when they can't be. */
  prices: (table: ReactNode) => ReactNode;
}) {
  const several = car.sides.length > 1;
  return (
    <>
      <Hero record={record} car={car} catalogue={catalogue} />
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <div className="flex min-w-0 flex-col gap-4 lg:flex-[3]">
          <Where car={car} brochures={catalogue.brochures ?? []} />
          {markets}
          <Protection sides={car.sides} later={catalogue.pictures} />
          {prices(
            <TrimPrices
              markets={record.markets.map((m) => ({
                code: m.market_code,
                name: marketName(m.market_code),
              }))}
              trims={record.trims.map((t) => ({
                id: t.id,
                name: t.name_en,
                prices: Object.fromEntries(
                  record.markets.map((m) => {
                    const price = t.prices.find((p) => p.market_code === m.market_code);
                    return [m.market_code, sourced(price, m.currency)];
                  }),
                ),
              }))}
            />,
          )}
          <Colours record={record} />
          <HandOut car={car} several={several} hasOrigin={catalogue.origin !== null} />
        </div>
        <aside className="flex min-w-0 flex-col gap-4 lg:flex-1">
          <CarNeeds
            sides={car.sides}
            lines={missing(record, car, catalogue)}
            later={catalogue.pictures}
          />
          <LineList
            title={copy.go.title}
            lines={goTo([car], catalogue.open, "car").map((g) => ({ ...g, key: g.href }))}
          />
          <LineList
            title={copy.parts.title}
            lines={CAR_PARTS.map((part) => ({
              key: part,
              label: copy.parts[part],
              href: carsHref({ car: car.id, tab: part }),
            }))}
          />
        </aside>
      </div>
    </>
  );
}

function Figure({ value, children }: { value: string; children: string }) {
  return (
    <div className="flex min-w-0 flex-col-reverse justify-end">
      <dt className="text-admin-ink-muted text-xs">{children}</dt>
      <dd className="text-xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

/**
 * Beside the facts, two fifths of the card up to 30rem and set into it, so facts that are taller leave no
 * strip under it; above them, edge to edge, while the card is too narrow for both. The card's own width
 * decides (a container query), because the sidebar takes part of the screen's.
 */
const HERO_PICTURE = "@2xl:m-4 @2xl:w-2/5 @2xl:max-w-120 @2xl:self-start @2xl:rounded-md";

function Hero({ record, car, catalogue: { origin, editor } }: Props) {
  const colours = record.options.filter((x) => x.kind === "exterior_color").length;
  const interiors = record.options.filter((x) => x.kind === "interior_color").length;
  const checks = car.sides.reduce((n, s) => n + s.checks, 0);
  const ok = car.sides.reduce((n, s) => n + s.ok, 0);
  const markets = [...new Set(car.sides.flatMap((s) => s.markets))].map(marketName);
  const several = car.sides.length > 1;
  const together = car.sides.flatMap((s) => (s.shared ? [s.marketName] : []));
  const brands = brandSides([car]);
  const picture = car.picture;
  return (
    <section
      aria-labelledby="car-name"
      className="admin-card border-admin-line text-dense @container overflow-hidden rounded-lg border"
    >
      <div className="flex flex-col @2xl:flex-row">
        {picture === undefined ? (
          <PictureFrame className={HERO_PICTURE}>
            <CarImageFrame
              view="side"
              image={null}
              placeholder="shape"
              placeholderLabel={copy.car.side(car.name)}
            />
          </PictureFrame>
        ) : (
          <CarPicture
            src={picture}
            cars={car.sides}
            label={copy.car.side(car.name)}
            className={HERO_PICTURE}
          />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-4 px-5 py-5">
          <div className="flex flex-col gap-1">
            <h2 id="car-name" className="text-2xl leading-tight font-semibold break-words">
              {car.name}
            </h2>
            <p className="text-admin-ink-muted">
              {[
                car.brandName,
                markets.length > 0 ? o.sold(list(markets)) : null,
                copy.trims.count(car.trims),
                copy.colours(colours),
                copy.interiors(interiors),
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <CarBadges car={car} />
          </div>
          {car.used !== null || checks > 0 ? (
            <dl className="border-admin-line grid grid-cols-3 gap-3 border-t pt-4">
              {car.used === null ? null : <Figure value={num(car.used)}>{o.usedMeta}</Figure>}
              {car.opens === null ? null : <Figure value={num(car.opens)}>{o.opens}</Figure>}
              {checks > 0 ? (
                // Rounded down: "100%" is only ever every check.
                <Figure value={`${Math.floor((1000 * ok) / checks) / 10}%`}>{o.working}</Figure>
              ) : null}
            </dl>
          ) : null}
          {car.used !== null && together.length > 0 ? (
            <p className="text-admin-ink-muted">{o.together(list(together))}</p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {editor && origin
              ? brands.map((s, i) => (
                  <CurrentAdminLink
                    key={s.brandKey}
                    primary={i === 0}
                    href={currentAdmin.cars(origin, s.brandKey)}
                  >
                    {copy.current.edit(brands.length > 1 ? s.marketName : null)}
                  </CurrentAdminLink>
                ))
              : null}
            {car.sides.map((s) =>
              s.href ? (
                <Button key={s.key} asChild size="sm" variant="secondary" className="min-h-11">
                  <a
                    href={s.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={copy.openOf(car.name, several ? s.marketName : null)}
                  >
                    {`${several ? o.configurator(s.marketName) : copy.car.configurator} ↗`}
                  </a>
                </Button>
              ) : null,
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

const HEALTH_INK = {
  working: "text-admin-success font-semibold",
  failing: "text-admin-error font-semibold",
  unchecked: "text-admin-ink-muted",
} as const;

const BROCHURE_INK = {
  published: HEALTH_INK.working,
  work: "font-semibold",
  down: "text-admin-warning font-semibold",
  none: "text-admin-ink-muted",
} as const;

/** Where the car is, a card for each place. */
function Where({ car, brochures }: { car: CatalogueCar; brochures: readonly Brochure[] }) {
  if (car.sides.length === 0 && !car.showroom && brochures.length === 0) return null;
  const card = "border-admin-line flex min-w-0 flex-col gap-1 rounded-md border px-3 py-2";
  return (
    <Panel title={o.where}>
      <ul className="grid gap-3 sm:grid-cols-2">
        {car.sides.map((s) => (
          <li key={s.key} className={card}>
            <b className="font-semibold">{o.configurator(s.marketName)}</b>
            {s.health ? <span className={HEALTH_INK[s.health]}>{h.states[s.health]}</span> : null}
            {s.used === null ? null : (
              <span className="text-admin-ink-muted">{`${num(s.used)} ${o.usedMeta}`}</span>
            )}
          </li>
        ))}
        {car.showroom ? (
          <li className={card}>
            <b className="font-semibold">{copy.showroom.title}</b>
            {car.showroom.length > 0 ? (
              <span className={HEALTH_INK.working}>{copy.showroom.in(list(car.showroom))}</span>
            ) : (
              <span className="text-admin-ink-muted">{copy.showroom.out}</span>
            )}
          </li>
        ) : null}
        {brochures.map((b, i) => (
          <li key={i} className={card}>
            <b className="font-semibold">{copy.brochure.title(b.marketName)}</b>
            <span className={BROCHURE_INK[b.state]}>
              {b.state === "none" && !b.sure ? copy.brochure.unsure : copy.brochure.states[b.state]}
            </span>
            {b.newVersion ? (
              <span className="text-admin-ink-muted">{copy.brochure.newVersion}</span>
            ) : null}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Colours({ record }: { record: CarAnswer }) {
  if (record.options.length === 0) return null;
  return (
    <Panel title={o.options}>
      <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-3">
        {record.options.map((x) => (
          <li key={x.id} className="flex min-w-0 items-center gap-3">
            <SwatchChip first={x.swatch_hex} second={x.swatch_hex_2} />
            <span className="flex min-w-0 flex-col">
              <b className="font-semibold break-words">{x.name_en}</b>
              <span className="text-admin-ink-muted text-xs">{copy.options.one[x.kind]}</span>
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function HandOut({
  car,
  several,
  hasOrigin,
}: {
  car: CatalogueCar;
  several: boolean;
  hasOrigin: boolean;
}) {
  const lines = car.sides.flatMap((s) =>
    s.href && s.code
      ? [
          {
            key: `${s.key} link`,
            label: several ? h.linkIn(s.marketName) : copy.car.configurator,
            note: h.linkNote,
            text: s.href,
            button: h.copyLink,
            name: h.copyLinkOf(car.name, s.marketName),
          },
          {
            key: `${s.key} code`,
            label: several ? h.codeIn(s.marketName) : h.code,
            note: h.codeNote,
            text: s.code,
            button: h.copyCode,
            name: h.copyCodeOf(car.name, s.marketName),
          },
        ]
      : [],
  );
  return (
    <Panel title={copy.views.links}>
      {lines.length === 0 ? <Quiet>{hasOrigin ? h.none : h.noOrigin}</Quiet> : null}
      <ul>
        {lines.map((l) => (
          <li
            key={l.key}
            className="border-admin-line flex flex-wrap items-center gap-x-3 gap-y-1 border-t py-2"
          >
            <span className="flex min-w-0 flex-1 basis-52 flex-col">
              <b className="font-semibold">{l.label}</b>
              <span className="text-admin-ink-muted">{l.note}</span>
            </span>
            <CopyButton text={l.text} label={l.button} name={l.name} />
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** What this car still lacks. Only a client can be linked somewhere today, so only that is a link. */
function missing(record: CarAnswer, car: CatalogueCar, catalogue: Catalogue): ListLine[] {
  const c = copy.needs.ofCar;
  const lines: ListLine[] = record.markets
    .filter(
      (m) =>
        !record.trims.some((t) =>
          t.prices.some(
            (p) => p.market_code === m.market_code && (p.on_request || p.amount !== null),
          ),
        ),
    )
    .map((m) => ({ key: `price ${m.market_code}`, label: c.price(marketName(m.market_code)) }));
  for (const m of record.markets)
    if (
      record.trims.some((t) =>
        t.prices.some((p) => p.market_code === m.market_code && !p.is_official),
      )
    )
      lines.push({
        key: `unofficial ${m.market_code}`,
        label: c.unofficial(marketName(m.market_code)),
      });
  if (car.needs.includes("broken")) lines.unshift({ key: "broken", label: c.broken });
  if (car.needs.includes("client")) {
    const key = car.sides[0]?.brandKey;
    lines.push({
      key: "client",
      label: c.client,
      ...(catalogue.linker && catalogue.origin && key
        ? { href: currentAdmin.client(catalogue.origin, key), outside: true }
        : {}),
    });
  }
  if (car.needs.includes("arabic")) lines.push({ key: "arabic", label: c.arabic });
  return lines;
}
