import type { ReactNode } from "react";
import { currentAdmin } from "./configurator";
import { carsCopy as copy } from "./copy";
import type { CatalogueCar } from "./groups";
import type { Catalogue } from "./load";
import type { CarAnswer } from "./read";
import {
  isShown,
  readSettings,
  SWITCHES,
  USUAL_DRAG,
  type Interaction,
  type SettingsView,
} from "./settings";
import { CurrentAdminLink, Fact, Facts, Panel, Quiet } from "./view-parts";
import { idWords, list } from "./words";

// The car's configurator, as it is set up: the Setup and the Interactions tabs. Only to look at: nothing
// is drawn as a field, and Edit opens the current admin. A car sold in two markets has a configurator,
// and settings, for each; the read gives the main one's, so the page says whose they are.

const c = copy.setup;

interface Props {
  record: CarAnswer;
  car: CatalogueCar;
  catalogue: Catalogue;
}

const day = (at: string) =>
  new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Africa/Cairo" }).format(
    new Date(at),
  );

/** Whose settings these are, and where to change them. */
function Whose({ record, car, catalogue: { origin, editor } }: Props) {
  const [main, ...others] = car.everywhere;
  return (
    <div className="text-dense flex flex-wrap items-center gap-3">
      <div className="min-w-0 flex-1 basis-64">
        <h2 className="text-base font-semibold">
          {main ? c.of(main.marketName) : copy.car.configurator}
        </h2>
        {others.length > 0 && main ? (
          <p className="text-admin-warning">
            {c.onlyMain(main.marketName, list(others.map((o) => o.marketName)))}
          </p>
        ) : null}
        {record.settings ? (
          <p className="text-admin-ink-muted">{c.copied(day(record.settings.saved_at))}</p>
        ) : null}
      </div>
      {editor && origin ? (
        <CurrentAdminLink primary href={currentAdmin.cars(origin, main?.brandKey)}>
          {c.edit}
        </CurrentAdminLink>
      ) : null}
    </div>
  );
}

function Tab({ children, ...props }: Props & { children: (s: SettingsView) => ReactNode }) {
  const { settings } = props.record;
  return (
    <>
      <Whose {...props} />
      {settings ? (
        children(readSettings(settings.document))
      ) : (
        <p className="admin-card border-admin-line text-admin-ink-muted text-dense rounded-lg border px-4 py-4">
          {c.empty}
        </p>
      )}
    </>
  );
}

const named = (id: string | undefined) => (id ? idWords(id) : null);
/** The trim's own name where the id is that name; the id's words otherwise. */
const trimNamed = (record: CarAnswer, id: string | undefined) => {
  const said = named(id);
  return record.trims.find((t) => t.name_en.toLowerCase() === said?.toLowerCase())?.name_en ?? said;
};

export function Setup(props: Props) {
  const { record } = props;
  return (
    <Tab {...props}>
      {(s) => (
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
            </Facts>
            <Quiet>{c.notRead}</Quiet>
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
            <p className="wrap-anywhere">{record.asset_base_path ?? copy.none}</p>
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
    <Tab {...props}>
      {(s) => (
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
            <div className="grid gap-4 xl:grid-cols-2">
              {s.interactions.map((i) => (
                <OneInteraction key={i.id} of={i} />
              ))}
            </div>
          )}
        </>
      )}
    </Tab>
  );
}

function OneInteraction({ of: i }: { of: Interaction }) {
  const [a, b] = i.positions;
  return (
    <Panel title={i.label} note={i.visibleRange ? c.showsOn(...i.visibleRange) : undefined}>
      <div className="flex flex-col gap-4 sm:flex-row">
        <div className="sm:flex-1">
          <Spots spots={[a, b]} />
          <p className="text-admin-ink-muted pt-1 text-xs">{c.moves}</p>
        </div>
        <dl className="grid grid-cols-2 content-start gap-x-6 gap-y-3 sm:flex-1">
          <Fact label={c.filmFolder}>{i.folder}</Fact>
          <Fact label={c.filmStart}>{i.startFrame}</Fact>
          <Fact label={c.filmPictures}>{i.totalFrames}</Fact>
          <Fact label={c.filmSpeed}>{i.framesPerSecond}</Fact>
          <Fact label={c.position("A")}>{spotWords(a)}</Fact>
          <Fact label={c.position("B")}>{spotWords(b)}</Fact>
          <Fact label={c.back}>{i.reverse === false ? c.skip : c.reverse}</Fact>
          <Fact label={c.returns}>{i.returnToBaseOnComplete ? c.yes : c.no}</Fact>
        </dl>
      </div>
    </Panel>
  );
}

type Spot = Interaction["positions"][number] | undefined;

const spotWords = (s: Spot) =>
  s ? c.spot(s.frame ?? copy.none, s.x ?? copy.none, s.y ?? copy.none) : null;

/** Where the button is on the picture, at both ends. No car is drawn: a made-up one would sit wrong. */
function Spots({ spots }: { spots: readonly Spot[] }) {
  return (
    <div
      aria-hidden="true"
      className="bg-admin-well border-admin-line relative aspect-video overflow-hidden rounded-md border"
    >
      {spots.map((s, n) =>
        s?.x === undefined || s.y === undefined ? null : (
          <span
            key={n}
            className="border-admin-ink-muted bg-admin-panel absolute flex size-7 -translate-1/2 items-center justify-center rounded-full border-2 border-dashed text-xs font-bold"
            style={{ left: `${s.x}%`, top: `${s.y}%` }}
          >
            {n === 0 ? "A" : "B"}
          </span>
        ),
      )}
    </div>
  );
}
