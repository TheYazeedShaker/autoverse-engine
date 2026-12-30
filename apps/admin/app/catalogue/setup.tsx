import Link from "../../components/link";
import type { ReactNode } from "react";
import { marketsOf } from "../../lib/cars/directory";
import { loadTurn } from "../../lib/car-pictures/turn";
import { sideKey } from "../../lib/live/sides";
import { marketName } from "../../lib/shell/markets";
import { currentAdmin } from "./configurator";
import { carsCopy as copy } from "./copy";
import type { CatalogueCar } from "./groups";
import type { Catalogue } from "./load";
import { carsHref, type CarTab } from "./query";
import type { CarAnswer, SideSettings } from "./read";
import {
  differences,
  isShown,
  readSettings,
  SWITCHES,
  USUAL_DRAG,
  type Interaction,
  type SettingsView,
} from "./settings";
import { TurnPictures, TurnProtection, type Spot as Marked } from "./turn-pictures";
import { CurrentAdminLink, Fact, Facts, Panel, Quiet } from "./view-parts";
import { day, idWords, list } from "./words";

// The car's configurator, as it is set up: the Setup and the Interactions tabs. Only to look at: nothing
// is drawn as a field, and Edit opens the current admin. A car sold in two markets has a configurator,
// and settings, for each; the page shows one at a time and says what the other has differently. A
// database that can't give both yet gives the main one's, and the page says whose they are.

const c = copy.setup;

interface Props {
  record: CarAnswer;
  car: CatalogueCar;
  catalogue: Catalogue;
  /** The market asked for in the address. */
  side: string | null;
}

/** One market's configurator, with what its settings say. */
interface Shown {
  /** The market it is shown for, and the others it serves. */
  market: string | null;
  others: string[];
  marketName: string;
  brandKey: string | undefined;
  modelKey: string | undefined;
  settings: Pick<SideSettings, "saved_at" | "document"> | null;
  /** null: not read. */
  more: Pick<SideSettings, "turns" | "ambient"> | null;
  folder: string | null;
}

const onlyOne = <T,>(of: readonly T[]) => (of.length === 1 ? of[0] : undefined);

/** The sides that can be shown, the one asked for first. */
function shownSides({ record, car, catalogue, side }: Props): Shown[] {
  if (!catalogue.sides?.length) {
    const [main] = car.everywhere;
    return [
      {
        market: null,
        others: [],
        marketName: main?.marketName ?? "",
        brandKey: main?.brandKey,
        modelKey: main?.modelKey,
        settings: record.settings,
        more: null,
        folder: record.asset_base_path,
      },
    ];
  }
  const wanted = side ?? catalogue.market;
  const all = catalogue.sides.map((s) => {
    const markets = marketsOf(s);
    const market = markets.find((m) => m === wanted) ?? markets[0] ?? null;
    return {
      market,
      others: markets.filter((m) => m !== market).map(marketName),
      marketName: market ? marketName(market) : copy.noMarket,
      brandKey: s.brand_key,
      modelKey: onlyOne(car.everywhere.filter((e) => e.brandKey === s.brand_key))?.modelKey,
      settings: s.settings ?? null,
      more: s.settings ?? null,
      folder: s.frames_url,
    };
  });
  return [...all].sort((a, b) => Number(b.market === wanted) - Number(a.market === wanted));
}

/** Whose settings these are, the other market's, and where to change them. */
function Whose({ shown, car, catalogue, tab }: Props & { tab: CarTab; shown: Shown[] }) {
  const { origin, editor, sides } = catalogue;
  const [one] = shown;
  const [main, ...others] = car.everywhere;
  if (!one) return null;
  // With one market chosen in the top bar there is nothing to pick.
  const picks = catalogue.market ? [] : (catalogue.sides?.flatMap((s) => marketsOf(s)) ?? []);
  return (
    <div className="text-dense flex flex-wrap items-center gap-3">
      <div className="min-w-0 flex-1 basis-64">
        <h2 className="text-base font-semibold">
          {one.marketName ? c.of(one.marketName) : copy.car.configurator}
        </h2>
        {!sides && main && others.length > 0 ? (
          <p className="text-admin-warning">
            {c.onlyMain(main.marketName, list(others.map((o) => o.marketName)))}
          </p>
        ) : null}
        {one.others.length > 0 ? <p>{c.sameAs(list(one.others))}</p> : null}
        {one.settings ? (
          <p className="text-admin-ink-muted">{c.copied(day(one.settings.saved_at))}</p>
        ) : null}
      </div>
      {picks.length > 1 ? (
        <nav aria-label={c.which}>
          <ul className="admin-card border-admin-line-strong flex overflow-hidden rounded-lg border">
            {picks.map((market) => (
              <li key={market} className="flex">
                <Link
                  href={carsHref({ car: car.id, tab, side: market })}
                  prefetch={false}
                  aria-current={market === one.market ? "true" : undefined}
                  className="aria-[current=true]:bg-admin-ink aria-[current=true]:text-admin-panel hover:not-aria-[current=true]:bg-admin-well focus-visible:outline-admin-focus flex min-h-11 min-w-11 items-center justify-center px-4 focus-visible:outline-2 focus-visible:-outline-offset-2 aria-[current=true]:font-semibold"
                >
                  {marketName(market)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
      {editor && origin ? (
        <CurrentAdminLink primary href={currentAdmin.cars(origin, one.brandKey)}>
          {c.edit}
        </CurrentAdminLink>
      ) : null}
    </div>
  );
}

function Tab({
  children,
  tell,
  ...props
}: Props & {
  tab: CarTab;
  /** This tab's settings in words, for telling two markets apart. */
  tell: (s: SettingsView, shown: Shown) => Record<string, string>;
  children: (s: SettingsView, shown: Shown) => ReactNode;
}) {
  const shown = shownSides(props);
  const [one, other] = shown;
  if (!one) return null;
  const read = (s: Shown) => s.settings && readSettings(s.settings.document);
  const [mine, theirs] = [read(one), other ? read(other) : null];
  const apart = mine && theirs && other ? differences(tell(mine, one), tell(theirs, other)) : [];
  return (
    <>
      <Whose {...props} shown={shown} />
      {mine ? (
        children(mine, one)
      ) : (
        <p className="admin-card border-admin-line text-admin-ink-muted text-dense rounded-lg border px-4 py-4">
          {c.empty}
        </p>
      )}
      {other && apart.length > 0 ? (
        <Panel title={c.differs(one.marketName, other.marketName)}>
          <ul className="flex list-disc flex-col gap-1 ps-5">
            {apart.map((d) => (
              <li key={d.what}>{c.differ(d.what, one.marketName, d.a, other.marketName, d.b)}</li>
            ))}
          </ul>
        </Panel>
      ) : null}
    </>
  );
}

const named = (id: string | undefined) => (id ? idWords(id) : null);
/** The trim's own name where the id is that name; the id's words otherwise. */
const trimNamed = (record: CarAnswer, id: string | undefined) => {
  const said = named(id);
  return record.trims.find((t) => t.name_en.toLowerCase() === said?.toLowerCase())?.name_en ?? said;
};

const turnWords = (turns: SideSettings["turns"]) =>
  turns.map((t) => `${t.trim ?? copy.none} ${t.pictures ?? copy.none}`).join(", ");
const ambientWords = (type: string | null) =>
  type === null ? c.noAmbient : (c.ambientTypes[type] ?? idWords(type));

const said = (value: string | number | null | undefined) => String(value ?? copy.none);

function tellSetup(record: CarAnswer, s: SettingsView, { more }: Shown): Record<string, string> {
  const { defaults, ui, dayNight } = s;
  return {
    [c.startsOn]: said(defaults.frameIndex ?? 1),
    [c.sensitivity]: c.pixels(ui.dragSensitivity ?? USUAL_DRAG),
    [c.direction]: ui.reverseDrag ? c.reversed : c.normal,
    [c.opensTrim]: said(trimNamed(record, defaults.gradeId)),
    [c.opensColour]: said(named(defaults.colorId)),
    [c.opensInterior]: said(named(defaults.interiorId)),
    [c.lightings]: s.lightings.map((l) => l.label).join(", ") || copy.none,
    ...(more ? { [c.turns]: turnWords(more.turns), [c.ambient]: ambientWords(more.ambient) } : {}),
    ...Object.fromEntries(
      SWITCHES.map((key) => [c.switches[key], isShown(ui, key) ? c.shown : c.hidden]),
    ),
    ...Object.fromEntries(
      TEXTS.flatMap(({ key, size }) => {
        const font = key === "slogan" ? undefined : ui.fonts[key];
        const logo = key !== "slogan" && key !== "ui" && ui.iconMode[key];
        const px = size && ui[size];
        return [
          [c.font, logo ? c.logo : font?.family],
          [c.weight, font?.weight],
          [c.spacing, font?.tracking],
          [c.size, px ? `${px} px` : null],
        ].map(([what, value]) => [c.part(c.texts[key], String(what)), value || c.standard]);
      }),
    ),
    [c.dayPictures]: said(dayNight.day?.totalFrames),
    [c.daySpeed]: said(dayNight.day?.framesPerSecond),
    [c.nightPictures]: said(dayNight.night?.totalFrames),
    [c.nightSpeed]: said(dayNight.night?.framesPerSecond),
  };
}

function tellInteractions(record: CarAnswer, s: SettingsView): Record<string, string> {
  const base = s.interactionBase;
  return {
    [c.colour]: named(base.exteriorColorId) ?? c.standard,
    [c.trim]: trimNamed(record, base.gradeId) ?? c.standard,
    [c.interactions]: s.interactions.map((i) => i.label).join(", ") || copy.none,
    ...Object.fromEntries(
      s.interactions.flatMap((i) =>
        [
          [c.button, i.visibleRange?.join("–")],
          [c.filmFolder, i.folder],
          [c.filmStart, i.startFrame],
          [c.filmPictures, i.totalFrames],
          [c.filmSpeed, i.framesPerSecond],
          [c.position("A"), spotWords(i.positions[0])],
          [c.position("B"), spotWords(i.positions[1])],
          [c.back, i.reverse === false ? c.skip : c.reverse],
          [c.returns, i.returnToBaseOnComplete ? c.yes : c.no],
        ].map(([what, value]) => [c.part(i.label, String(what)), said(value)]),
      ),
    ),
  };
}

export function Setup(props: Props) {
  const { record } = props;
  return (
    <Tab {...props} tab="setup" tell={(s, one) => tellSetup(record, s, one)}>
      {(s, one) => (
        <>
          <Panel title={c.turning} note={c.turningNote}>
            <Facts>
              <Fact label={c.trimOrder}>
                {record.trims.map((t) => t.name_en).join(", ") || null}
              </Fact>
              <Fact label={c.startsOn}>{s.defaults.frameIndex ?? 1}</Fact>
              <Fact label={c.sensitivity}>
                {s.ui.dragSensitivity
                  ? c.pixels(s.ui.dragSensitivity)
                  : `${c.pixels(USUAL_DRAG)} (${c.standard.toLowerCase()})`}
              </Fact>
              <Fact label={c.direction}>{s.ui.reverseDrag ? c.reversed : c.normal}</Fact>
              <Fact label={c.opensTrim}>{trimNamed(record, s.defaults.gradeId)}</Fact>
              <Fact label={c.opensColour}>{named(s.defaults.colorId)}</Fact>
              <Fact label={c.opensInterior}>{named(s.defaults.interiorId)}</Fact>
              <Fact label={c.lightings}>{s.lightings.map((l) => l.label).join(", ") || null}</Fact>
              {one.more ? (
                <>
                  <Fact label={c.turns}>{turnWords(one.more.turns) || null}</Fact>
                  <Fact label={c.ambient}>{ambientWords(one.more.ambient)}</Fact>
                </>
              ) : null}
            </Facts>
            {one.more ? null : <Quiet>{c.notRead}</Quiet>}
          </Panel>

          <Panel title={c.visitors}>
            <ul className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
              {SWITCHES.map((key) => {
                const on = isShown(s.ui, key);
                return (
                  <li
                    key={key}
                    className="border-admin-line flex min-h-11 items-center justify-between gap-3 border-t"
                  >
                    <span>{c.switches[key]}</span>
                    <span className={on ? "font-semibold" : "text-admin-ink-muted"}>
                      {on ? c.shown : c.hidden}
                    </span>
                  </li>
                );
              })}
            </ul>
          </Panel>

          <Panel title={c.text}>
            <ul className="grid gap-4 sm:grid-cols-2">
              {TEXTS.map(({ key, size }) => {
                const font = key === "slogan" ? undefined : s.ui.fonts[key];
                const logo = key !== "slogan" && key !== "ui" && s.ui.iconMode[key];
                const px = size && s.ui[size];
                return (
                  <li key={key} className="border-admin-line flex flex-col gap-2 border-t pt-3">
                    <h4 className="font-semibold">{c.texts[key]}</h4>
                    <dl className="grid grid-cols-2 gap-x-6 gap-y-2">
                      {key === "slogan" ? null : (
                        <>
                          <Fact label={c.font}>{logo ? c.logo : font?.family || c.standard}</Fact>
                          <Fact label={c.weight}>{font?.weight || c.standard}</Fact>
                          <Fact label={c.spacing}>{font?.tracking || c.standard}</Fact>
                        </>
                      )}
                      {size ? <Fact label={c.size}>{px ? `${px} px` : c.standard}</Fact> : null}
                    </dl>
                  </li>
                );
              })}
            </ul>
          </Panel>

          <Panel title={c.dayNight} note={c.dayNightNote}>
            {s.dayNight.day || s.dayNight.night ? (
              <Facts>
                <Fact label={c.dayPictures}>{s.dayNight.day?.totalFrames}</Fact>
                <Fact label={c.daySpeed}>{s.dayNight.day?.framesPerSecond}</Fact>
                <Fact label={c.nightPictures}>{s.dayNight.night?.totalFrames}</Fact>
                <Fact label={c.nightSpeed}>{s.dayNight.night?.framesPerSecond}</Fact>
              </Facts>
            ) : (
              <Quiet>{c.noDayNight}</Quiet>
            )}
          </Panel>

          <Panel title={c.folder} note={c.folderNote}>
            <p className="wrap-anywhere">{one.folder ?? copy.none}</p>
          </Panel>
        </>
      )}
    </Tab>
  );
}

const TEXTS = [
  { key: "brandName", size: "brandNameSize" },
  { key: "modelName", size: "modelNameSize" },
  { key: "trim", size: "trimSize" },
  { key: "ui", size: null },
  { key: "slogan", size: "sloganSize" },
] as const;

export function Interactions(props: Props) {
  return (
    <Tab {...props} tab="interactions" tell={(s) => tellInteractions(props.record, s)}>
      {(s, one) => (
        <>
          <Panel title={c.behind} note={c.behindNote}>
            <Facts>
              <Fact label={c.colour}>{named(s.interactionBase.exteriorColorId) ?? c.standard}</Fact>
              <Fact label={c.trim}>
                {trimNamed(props.record, s.interactionBase.gradeId) ?? c.standard}
              </Fact>
            </Facts>
          </Panel>
          {s.interactions.length === 0 ? (
            <p className="admin-card border-admin-line text-admin-ink-muted text-dense rounded-lg border px-4 py-4">
              {c.noInteractions}
            </p>
          ) : (
            <AllInteractions of={s} shown={one} catalogue={props.catalogue} />
          )}
        </>
      )}
    </Tab>
  );
}

/** The ends of a button's way that name a picture and a place on it. */
const marked = (i: Interaction): Marked[] =>
  i.positions
    .slice(0, ENDS.length)
    .flatMap(({ frame, x, y }, n) =>
      frame === undefined || x === undefined || y === undefined
        ? []
        : [{ end: ENDS[n] ?? "", frame, x, y }],
    );
const ENDS = ["A", "B"];

function AllInteractions({
  of: { interactions, interactionBase },
  shown: { brandKey = "", modelKey = "" },
  catalogue,
}: {
  of: SettingsView;
  shown: Shown;
  catalogue: Catalogue;
}) {
  const car = {
    brandKey,
    modelKey,
    colour: interactionBase.exteriorColorId ?? null,
    trim: interactionBase.gradeId ?? null,
  };
  // Asked once for the whole tab, and not waited for: the page is sent without it.
  const later = loadTurn(
    car,
    interactions.flatMap((i) => marked(i).map((m) => m.frame)),
  );
  return (
    <>
      <div className="text-dense">
        <TurnProtection later={catalogue.pictures} side={sideKey(brandKey, modelKey)} />
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        {interactions.map((i) => (
          <OneInteraction
            key={i.id}
            of={i}
            pictures={
              <TurnPictures
                later={later}
                car={car}
                spots={marked(i)}
                name={i.label}
                maker={catalogue.editor}
              />
            }
          />
        ))}
      </div>
    </>
  );
}

function OneInteraction({ of: i, pictures }: { of: Interaction; pictures: ReactNode }) {
  const [a, b] = i.positions;
  return (
    <Panel title={i.label} note={i.visibleRange ? c.showsOn(...i.visibleRange) : undefined}>
      {pictures}
      <p className="text-admin-ink-muted text-xs">{c.moves}</p>
      <dl className="grid grid-cols-2 content-start gap-x-6 gap-y-3">
        <Fact label={c.position("A")}>{spotWords(a)}</Fact>
        <Fact label={c.position("B")}>{spotWords(b)}</Fact>
        <Fact label={c.filmFolder}>{i.folder}</Fact>
        <Fact label={c.filmStart}>{i.startFrame}</Fact>
        <Fact label={c.filmPictures}>{i.totalFrames}</Fact>
        <Fact label={c.filmSpeed}>{i.framesPerSecond}</Fact>
        <Fact label={c.back}>{i.reverse === false ? c.skip : c.reverse}</Fact>
        <Fact label={c.returns}>{i.returnToBaseOnComplete ? c.yes : c.no}</Fact>
      </dl>
    </Panel>
  );
}

type Spot = Interaction["positions"][number] | undefined;

const spotWords = (s: Spot) =>
  s ? c.spot(s.frame ?? copy.none, s.x ?? copy.none, s.y ?? copy.none) : null;
