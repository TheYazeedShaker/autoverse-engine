import { Button, Tabs } from "@autoverse/ui";
import Link from "next/link";
import { CELL, HEAD, NUMBER } from "../analytics/parts";
import { Badge } from "../leads/badge";
import type { ConfiguratorLink } from "./configurator";
import { carsCopy as copy } from "./copy";
import { CAR_TABS, carsHref, type CarTab } from "./query";
import {
  OPTION_KINDS,
  type CarAnswer,
  type Option,
  type Picture,
  type SpecTab,
  type Trim,
} from "./read";
import { readSettings } from "./settings";
import { Arabic, CarBadges, Fact, Facts, Panel, Quiet, SwatchChip } from "./view-parts";
import { idWords, priceWords, statWords, STATE_TONES } from "./words";

// One car, as the approved design's editor draws it, to look at only. Each part is at its own address.
// Left out: every button that changes something, the change history link, Preview draft, the page
// content tab, and the spec sheet import. docs/runbooks/admin-catalogue.md has the whole list.

export interface CarViewProps {
  car: CarAnswer;
  tab: CarTab;
  brand: string | null;
  configurator: readonly ConfiguratorLink[];
}

export function CarView({ car, tab, brand, configurator }: CarViewProps) {
  return (
    <>
      <Link
        href={carsHref({ brand })}
        prefetch={false}
        className="admin-link text-dense flex min-h-11 w-fit min-w-11 items-center"
      >
        {copy.back}
      </Link>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="text-lg font-semibold break-words">{car.name_en}</h2>
        <span className="text-admin-ink-muted text-dense">{car.brand_name}</span>
        <CarBadges car={car} />
        {configurator.length > 0 ? (
          <div className="flex flex-wrap gap-2 sm:ms-auto">
            {configurator.map((l) => (
              <Button key={l.href} asChild variant="secondary" className="min-h-11">
                <a
                  href={l.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={copy.openOf(car.name_en, l.market)}
                >
                  {copy.openIn(l.market)}
                </a>
              </Button>
            ))}
          </div>
        ) : null}
      </div>
      <p className="text-admin-ink-muted text-dense">{copy.viewOnly}</p>
      <Tabs
        label={copy.tabs.label}
        tabs={CAR_TABS.map((id) => ({
          id,
          // A short word is padded to the 44 px every target has.
          label: <span className="min-w-11 text-center">{copy.tabs[id]}</span>,
          href: carsHref({ brand, car: car.id, tab: id }),
        }))}
        current={tab}
        link={Link}
      />
      <Part car={car} tab={tab} />
    </>
  );
}

function Part({ car, tab }: { car: CarAnswer; tab: CarTab }) {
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
    case "settings":
      return <Settings car={car} />;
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
          <Fact label={c.fuel}>{car.fuel}</Fact>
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
          <Fact label={c.sale}>
            {car.sale_status === "coming_soon" ? copy.comingSoon : c.onSale}
          </Fact>
          <Fact label={c.enhanced}>
            {car.enhanced_url ? (
              <a
                href={car.enhanced_url}
                target="_blank"
                rel="noopener noreferrer"
                className="admin-link inline-flex min-h-11 items-center"
              >
                {c.enhancedOpen}
              </a>
            ) : null}
          </Fact>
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
        <Fact label={c.fuel}>{trim.fuel ?? car.fuel}</Fact>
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
              {priceWords(
                trim.prices.find((p) => p.market_code === m.market_code),
                m.currency,
              )}
            </Fact>
          ))}
        </Facts>
      )}
    </Panel>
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

function OneOption({ option: o, car }: { option: Option; car: CarAnswer }) {
  const c = copy.options;
  const names = car.trims.filter((t) => o.trim_ids.includes(t.id)).map((t) => t.name_en);
  const currency = new Map(car.markets.map((m) => [m.market_code, m.currency]));
  const prices = o.prices.map(
    (p) => `${p.market_code}: ${priceWords(p, currency.get(p.market_code) ?? "")}`,
  );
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
        {prices.length > 0 ? <span className="text-xs">{prices.join(" · ")}</span> : null}
        {o.selectable ? null : (
          <span className="text-admin-warning text-xs">
            {[c.notSelectable, o.unavailable_reason_en].filter(Boolean).join(": ")}
          </span>
        )}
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

const day = (at: string) =>
  new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Africa/Cairo" }).format(
    new Date(at),
  );

function Settings({ car }: { car: CarAnswer }) {
  const c = copy.settings;
  if (!car.settings) return <Empty>{c.empty}</Empty>;
  const s = readSettings(car.settings.document);
  const named = (id: string | undefined) => (id ? idWords(id) : null);
  const shown = Object.entries(c.ui).flatMap(([key, label]) => (s.ui[key] === true ? [label] : []));
  const { dragSensitivity, reverseDrag } = s.ui;
  return (
    <>
      <p className="text-admin-ink-muted text-dense">
        {c.saved(car.settings.version, day(car.settings.saved_at))}
      </p>
      <Panel title={c.frames}>
        <Facts>
          <Fact label={c.turn}>{s.model.totalFrames}</Fact>
          <Fact label={c.lightings}>{s.lightings.map((l) => l.label).join(", ") || null}</Fact>
          <Fact label={c.dayNight}>{s.dayNight ? c.has : c.hasNot}</Fact>
          <Fact label={c.folder}>{car.asset_base_path}</Fact>
        </Facts>
      </Panel>
      <Panel title={c.opensOn}>
        <Facts>
          <Fact label={c.trim}>{named(s.defaults.gradeId)}</Fact>
          <Fact label={c.colour}>{named(s.defaults.colorId)}</Fact>
          <Fact label={c.interior}>{named(s.defaults.interiorId)}</Fact>
          <Fact label={c.frame}>{s.defaults.frameIndex}</Fact>
        </Facts>
      </Panel>
      <Panel title={c.drag}>
        <Facts>
          <Fact label={c.sensitivity}>
            {typeof dragSensitivity === "number" ? dragSensitivity : c.usual}
          </Fact>
          <Fact label={c.direction}>{reverseDrag === true ? c.reversed : c.normal}</Fact>
          <Fact label={c.shown}>{shown.join(", ") || c.nothingShown}</Fact>
        </Facts>
      </Panel>
      <Panel title={c.interactions} note={String(s.interactions.length)}>
        {s.interactions.length === 0 ? (
          <Quiet>{c.noInteractions}</Quiet>
        ) : (
          <table className="-mx-4 border-collapse">
            <thead>
              <tr className="border-admin-line border-b text-start">
                <th scope="col" className={`${HEAD} text-start`}>
                  {c.action}
                </th>
                <th scope="col" className={`${HEAD} ${NUMBER}`}>
                  {c.frames}
                </th>
                <th scope="col" className={`${HEAD} ${NUMBER} max-sm:hidden`}>
                  {c.framesPerSecond}
                </th>
                <th scope="col" className={`${HEAD} ${NUMBER}`}>
                  {c.visible}
                </th>
              </tr>
            </thead>
            <tbody>
              {s.interactions.map((i) => (
                <tr key={i.id} className="border-admin-line border-b last:border-b-0">
                  <th scope="row" className={`${CELL} text-start font-semibold break-words`}>
                    {i.label}
                  </th>
                  <td className={`${CELL} ${NUMBER}`}>{i.totalFrames ?? copy.none}</td>
                  <td className={`${CELL} ${NUMBER} max-sm:hidden`}>
                    {i.framesPerSecond ?? copy.none}
                  </td>
                  <td className={`${CELL} ${NUMBER}`}>
                    {i.visibleRange ? i.visibleRange.join("–") : copy.none}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </>
  );
}
