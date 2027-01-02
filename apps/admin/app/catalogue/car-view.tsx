import { pickTab, Tabs } from "@autoverse/ui";
import type { ReactNode } from "react";
import Link from "../../components/link";
import { Badge } from "../leads/badge";
import { CarOverview } from "./car-overview";
import { carsCopy as copy } from "./copy";
import type { CatalogueCar } from "./groups";
import type { Catalogue } from "./load";
import { CAR_TABS, carsHref, type CarPart, type CarTab } from "./query";
import {
  OPTION_KINDS,
  type CarAnswer,
  type Option,
  type Picture,
  type SpecTab,
  type Trim,
  type TrimPrice,
} from "./read";
import { Interactions, Setup } from "./setup";
import {
  Arabic,
  CarBadges,
  Fact,
  Facts,
  NotOfficial,
  Panel,
  Quiet,
  SwatchChip,
  Trail,
} from "./view-parts";
import { priceWords, statWords, STATE_TONES } from "./words";

// One car: its overview (car-overview.tsx), its configurator (setup.tsx), and everything else recorded
// about it, part by part, to look at only. Each is at its own address.

export interface CarViewProps {
  record: CarAnswer;
  car: CatalogueCar;
  catalogue: Catalogue;
  tab: CarTab;
  side: string | null;
  /** Its markets, to change (markets/on-page.tsx). */
  markets: ReactNode;
  /** Its prices, to change (prices/on-page.tsx), or the table given when they can't be. */
  prices: (table: ReactNode) => ReactNode;
}

export function CarView({ record, car, catalogue, tab, side, markets, prices }: CarViewProps) {
  return (
    <>
      <Trail
        to={[
          { label: copy.trail, href: "/catalogue" },
          { label: car.brandName, href: carsHref({ brand: car.brand }) },
        ]}
        here={car.name}
      />
      {tab === "overview" ? null : (
        // The overview has its own heading.
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="text-lg font-semibold break-words">{car.name}</p>
          <CarBadges car={car} />
        </div>
      )}
      <Tabs
        label={copy.tabs.label}
        tabs={CAR_TABS.map((id) => ({
          id,
          // A short word is padded to the 44 px every target has.
          label: <span className="min-w-11 text-center">{copy.tabs[id]}</span>,
          // The side stays while moving between Setup and Interactions.
          href: carsHref({ car: car.id, tab: id, side: id === "overview" ? null : side }),
        }))}
        current={pickTab(tab, CAR_TABS)}
        link={Link}
      />
      {tab === "overview" ? (
        <CarOverview
          record={record}
          car={car}
          catalogue={catalogue}
          markets={markets}
          prices={prices}
        />
      ) : tab === "setup" ? (
        <Setup record={record} car={car} catalogue={catalogue} side={side} />
      ) : tab === "interactions" ? (
        <Interactions record={record} car={car} catalogue={catalogue} side={side} />
      ) : (
        <>
          <h2 className="text-base font-semibold">{copy.parts[tab]}</h2>
          <Part car={record} tab={tab} />
        </>
      )}
      <p className="text-admin-ink-muted text-dense">{copy.viewOnly}</p>
    </>
  );
}

function Part({ car, tab }: { car: CarAnswer; tab: CarPart }) {
  switch (tab) {
    case "identity":
      return <Identity car={car} />;
    case "stats":
      return <CardStats car={car} />;
    case "trims":
      return <Trims car={car} />;
    case "options":
      return <Options car={car} />;
    case "specs":
      return <Specs specs={car.specs} trims={car.trims} />;
    case "media":
      return <Media pictures={car.pictures} trims={car.trims} />;
  }
}

const Empty = ({ children }: { children: string }) => (
  <p className="admin-card border-admin-line text-admin-ink-muted text-dense rounded-lg border px-4 py-4">
    {children}
  </p>
);

function Identity({ car }: { car: CarAnswer }) {
  const c = copy.identity;
  return (
    <>
      <Panel title={c.names}>
        <Facts>
          <Fact label={c.nameEn}>{car.name_en}</Fact>
          <Fact label={c.nameAr}>
            <Arabic>{car.name_ar}</Arabic>
            {car.name_ar === car.name_en ? (
              <span className="text-admin-ink-muted block text-xs">{c.sameName}</span>
            ) : null}
          </Fact>
          <Fact label={c.badge}>{car.badge_label}</Fact>
        </Facts>
      </Panel>
      <Panel title={c.classification}>
        <Facts>
          <Fact label={c.year}>{car.year}</Fact>
          <Fact label={c.body}>{car.body_type}</Fact>
          <Fact label={c.fuelCategory}>{car.fuel_category}</Fact>
          <Fact label={c.drive}>{car.drive}</Fact>
          <Fact label={c.transmission}>{car.transmission}</Fact>
          <Fact label={c.seats}>{car.seats}</Fact>
          <Fact label={c.order}>{car.order_index + 1}</Fact>
        </Facts>
      </Panel>
      <Panel title={c.state}>
        <Facts>
          <Fact label={c.publish}>{copy.states[car.publish_state]}</Fact>
        </Facts>
        <Quiet>{c.stateHelp}</Quiet>
      </Panel>
    </>
  );
}

function CardStats({ car }: { car: CarAnswer }) {
  const figures = statWords(car);
  if (car.efficiency_label_en && car.efficiency_value) {
    figures.push({ label: car.efficiency_label_en, value: car.efficiency_value });
  }
  if (figures.length === 0) return <Empty>{copy.stats.empty}</Empty>;
  return (
    <Panel title={copy.stats.title}>
      <Facts>
        {figures.map((f) => (
          <Fact key={f.label} label={f.label}>
            {f.value}
          </Fact>
        ))}
      </Facts>
    </Panel>
  );
}

function Trims({ car }: { car: CarAnswer }) {
  const c = copy.trims;
  if (car.trims.length === 0) return <Empty>{c.empty}</Empty>;
  return (
    <>
      <p className="text-admin-ink-muted text-dense">{c.count(car.trims.length)}</p>
      {car.trims.map((t) => (
        <OneTrim key={t.id} trim={t} car={car} />
      ))}
    </>
  );
}

function OneTrim({ trim, car }: { trim: Trim; car: CarAnswer }) {
  const c = copy.trims;
  const own = statWords(trim);
  return (
    <Panel title={trim.name_en}>
      <Facts>
        <Fact label={copy.identity.nameAr}>
          <Arabic>{trim.name_ar}</Arabic>
        </Fact>
        <Fact label={copy.identity.publish}>
          <Badge tone={STATE_TONES[trim.publish_state]}>{copy.states[trim.publish_state]}</Badge>
        </Fact>
        <Fact label={c.drive}>{trim.drive ?? car.drive}</Fact>
        <Fact label={c.own}>
          {own.length === 0 ? c.inherits : own.map((f) => `${f.label} ${f.value}`).join(" · ")}
        </Fact>
      </Facts>
      <h4 className="text-admin-ink-muted text-xs font-semibold">{c.prices}</h4>
      {car.markets.length === 0 ? (
        <Quiet>{c.noMarkets}</Quiet>
      ) : (
        <Facts>
          {car.markets.map((m) => (
            <Fact key={m.market_code} label={m.market_code}>
              <PriceOf
                price={trim.prices.find((p) => p.market_code === m.market_code)}
                currency={m.currency}
              />
            </Fact>
          ))}
        </Facts>
      )}
    </Panel>
  );
}

function PriceOf({ price, currency }: { price: TrimPrice | undefined; currency: string }) {
  return (
    <span className="flex flex-wrap items-center gap-x-2">
      {priceWords(price, currency)}
      {price && !price.is_official ? <NotOfficial /> : null}
    </span>
  );
}

function Options({ car }: { car: CarAnswer }) {
  if (car.options.length === 0) return <Empty>{copy.options.empty}</Empty>;
  return OPTION_KINDS.map((kind) => {
    const options = car.options.filter((o) => o.kind === kind);
    if (options.length === 0) return null;
    return (
      <Panel key={kind} title={copy.options.kinds[kind]} note={String(options.length)}>
        <ul className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
          {options.map((o) => (
            <OneOption key={o.id} option={o} car={car} />
          ))}
        </ul>
      </Panel>
    );
  });
}

// Its price and whether it can be ordered are left out: today both are the showroom's display data.
function OneOption({ option: o, car }: { option: Option; car: CarAnswer }) {
  const c = copy.options;
  const names = car.trims.filter((t) => o.trim_ids.includes(t.id)).map((t) => t.name_en);
  return (
    <li className="flex min-w-0 items-start gap-3">
      <SwatchChip first={o.swatch_hex} second={o.swatch_hex_2} />
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="font-semibold break-words">{o.name_en}</span>
        {o.name_ar === o.name_en ? null : (
          <span className="w-fit">
            <Arabic>{o.name_ar}</Arabic>
          </span>
        )}
        <span className="text-admin-ink-muted text-xs">
          {o.all_trims ? c.allTrims : c.onTrims(names.join(", "))}
        </span>
      </div>
    </li>
  );
}

function Specs({ specs, trims }: { specs: readonly SpecTab[]; trims: readonly Trim[] }) {
  const c = copy.specs;
  if (specs.length === 0) return <Empty>{c.empty}</Empty>;
  return specs.map((tab) => (
    <Panel key={tab.id} title={tab.title_en}>
      {tab.groups.map((g) => (
        <div key={g.id} className="flex flex-col gap-2">
          <h4 className="font-semibold">{g.title_en}</h4>
          {g.note_en ? (
            <Quiet>
              {c.note} {g.note_en}
            </Quiet>
          ) : null}
          {g.rows.length === 0 ? <Quiet>{c.noRows}</Quiet> : null}
          <dl className="flex flex-col">
            {g.rows.map((r) => (
              <div
                key={r.id}
                className="border-admin-line flex flex-col gap-1 border-t py-2 sm:flex-row sm:gap-6"
              >
                <dt className="min-w-0 break-words sm:w-1/3">
                  {r.key_en}
                  <span className="text-admin-ink-muted block text-xs">
                    <Arabic>{r.key_ar}</Arabic>
                  </span>
                </dt>
                <dd className="flex min-w-0 flex-1 flex-col gap-1 break-words">
                  {r.trim_values ? (
                    <PerTrim values={r.trim_values} trims={trims} />
                  ) : (
                    <Pair en={r.value_en ?? copy.none} ar={r.value_ar} />
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </Panel>
  ));
}

const Pair = ({ en, ar }: { en: string; ar: string | null }) => (
  <span className="flex flex-wrap gap-x-3">
    <span>{en}</span>
    {ar && ar !== en ? (
      <span className="text-admin-ink-muted">
        <Arabic>{ar}</Arabic>
      </span>
    ) : null}
  </span>
);

function PerTrim({
  values,
  trims,
}: {
  values: Record<string, { en: string; ar: string }>;
  trims: readonly Trim[];
}) {
  const shown = trims.map((t) => ({ trim: t, value: values[t.id] }));
  const differs = new Set(shown.map((s) => s.value?.en ?? "")).size > 1;
  return (
    <>
      {differs ? <span className="text-admin-ink-muted text-xs">{copy.specs.differs}</span> : null}
      {shown.map(({ trim, value }) => (
        <span key={trim.id} className="flex flex-wrap gap-x-3">
          <span className="text-admin-ink-muted">{trim.name_en}</span>
          <Pair en={value?.en ?? copy.none} ar={value?.ar ?? null} />
        </span>
      ))}
    </>
  );
}

function Media({ pictures, trims }: { pictures: readonly Picture[]; trims: readonly Trim[] }) {
  const c = copy.media;
  if (pictures.length === 0) return <Empty>{c.empty}</Empty>;
  return (
    <Panel title={c.title} note={String(pictures.length)}>
      <ul className="flex flex-col">
        {pictures.map((p) => (
          <li key={p.id} className="border-admin-line border-t py-3">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3 lg:grid-cols-5">
              <Fact label={c.view}>{p.view_key}</Fact>
              <Fact label={c.kind}>{c.kinds[p.kind]}</Fact>
              <Fact label={c.size}>
                {p.width && p.height ? `${p.width} × ${p.height}` : copy.none}
              </Fact>
              <Fact label={c.trim}>
                {p.trim_id ? trims.find((t) => t.id === p.trim_id)?.name_en : c.everyTrim}
              </Fact>
              <Fact label={c.public}>{p.published ? c.yes : c.no}</Fact>
            </dl>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
