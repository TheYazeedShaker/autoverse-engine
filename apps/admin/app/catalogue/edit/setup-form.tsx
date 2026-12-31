"use client";

import { carsCopy } from "../copy";
import { isShown, SWITCHES, USUAL_DRAG } from "../settings";
import { Panel, Quiet } from "../view-parts";
import { editCopy as copy } from "./copy";
import { CheckField, Fields, NumberField, PickField, useDraft, valueAt, WordsField } from "./draft";
import { SettingsForm, type Editing } from "./form";
import { WEIGHTS, type Choices } from "./rules";

// The Setup tab's form: the same panels, in the same order and words, as fields.

const c = carsCopy.setup;

export const SetupForm = (props: { of: Editing }) => (
  <SettingsForm {...props}>
    <SetupFields choices={props.of.choices} />
  </SettingsForm>
);

const TEXTS = [
  { key: "brandName", size: "brandNameSize", shown: "showBrandName", logo: true },
  { key: "modelName", size: "modelNameSize", shown: "showModelName", logo: true },
  { key: "trim", size: "trimSize", shown: "showTrim", logo: true },
  { key: "ui", size: null, shown: null, logo: false },
  { key: "slogan", size: "sloganSize", shown: "showSlogan", logo: false },
] as const;

function SetupFields({ choices }: { choices: Choices }) {
  const { before, now } = useDraft();
  const at = (place: string) => valueAt(now, place);
  const trim = choices.trims.find((t) => t.id === at("defaults.gradeId"));
  const offered = (all: Choices["colours"], ids: string[] | undefined) =>
    ids?.length ? all.filter((x) => ids.includes(x.id)) : all;
  const lightings = (now.lightings ?? []).flatMap((l) =>
    typeof l === "object" && l !== null && !Array.isArray(l) && typeof l.id === "string"
      ? [{ id: l.id, label: typeof l.label === "string" ? l.label : l.id }]
      : [],
  );
  const shown = (key: (typeof SWITCHES)[number]) => {
    const value = at(`ui.${key}`);
    return isShown({ [key]: typeof value === "boolean" ? value : undefined }, key);
  };
  return (
    <>
      <Panel title={c.turning} note={c.turningNote}>
        <Fields>
          <NumberField label={c.startsOn} place="defaults.frameIndex" />
          <NumberField
            label={c.sensitivity}
            place="ui.dragSensitivity"
            hint={copy.dragHint(USUAL_DRAG)}
            optional
          />
          <CheckField
            label={copy.reversed}
            place="ui.reverseDrag"
            checked={at("ui.reverseDrag") === true}
          />
          <PickField label={c.opensTrim} place="defaults.gradeId" options={choices.trims} />
          <PickField
            label={c.opensColour}
            place="defaults.colorId"
            options={offered(choices.colours, trim?.colours)}
          />
          <PickField
            label={c.opensInterior}
            place="defaults.interiorId"
            options={offered(choices.interiors, trim?.interiors)}
          />
          {lightings.length > 0 ? (
            <PickField label={copy.startLighting} place="defaults_lighting" options={lightings} />
          ) : null}
        </Fields>
      </Panel>

      <Panel title={c.visitors}>
        <div className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
          {SWITCHES.map((key) => {
            // Off stays off; one that is on can still be switched off (rules.ts).
            const locked = key === "showPrice" && valueAt(before, "ui.showPrice") === false;
            return (
              <CheckField
                key={key}
                label={locked ? copy.priceOff : c.switches[key]}
                place={`ui.${key}`}
                checked={shown(key)}
                locked={locked}
              />
            );
          })}
        </div>
      </Panel>

      <Panel title={c.text}>
        <div className="grid gap-x-6 gap-y-6 lg:grid-cols-2">
          {TEXTS.map(({ key, size, logo }) => {
            const old = at(`ui.fonts.${key}`);
            return (
              <fieldset
                key={key}
                className="border-admin-line flex min-w-0 flex-col gap-3 border-t pt-3"
              >
                <legend className="float-start mb-1 w-full font-semibold">{c.texts[key]}</legend>
                {logo && (choices.icons.includes(key) || at(`ui.iconMode.${key}`) === true) ? (
                  <CheckField
                    label={c.logo}
                    place={`ui.iconMode.${key}`}
                    checked={at(`ui.iconMode.${key}`) === true}
                  />
                ) : null}
                <div className="grid items-start gap-x-6 gap-y-3 sm:grid-cols-2">
                  {key === "slogan" ? null : (
                    <>
                      <FontField place={`ui.fonts.${key}.family`} fonts={choices.fonts} old={old} />
                      <PickField
                        label={c.weight}
                        place={`ui.fonts.${key}.weight`}
                        options={WEIGHTS.map((w) => ({ id: w, label: w }))}
                        none={copy.standard}
                      />
                      <WordsField
                        label={c.spacing}
                        place={`ui.fonts.${key}.tracking`}
                        hint={copy.spacingHint}
                        optional
                      />
                    </>
                  )}
                  {size ? <NumberField label={copy.sizeIn} place={`ui.${size}`} optional /> : null}
                </div>
              </fieldset>
            );
          })}
        </div>
      </Panel>

      <Panel title={c.dayNight} note={c.dayNightNote}>
        {at("dayNight.day") || at("dayNight.night") ? (
          <Fields>
            {(["day", "night"] as const).map((part) =>
              at(`dayNight.${part}`) ? (
                <FilmFields
                  key={part}
                  part={part}
                  pictures={part === "day" ? c.dayPictures : c.nightPictures}
                  speed={part === "day" ? c.daySpeed : c.nightSpeed}
                />
              ) : null,
            )}
          </Fields>
        ) : (
          <Quiet>{c.noDayNight}</Quiet>
        )}
      </Panel>
    </>
  );
}

/** An older file has only the font's name where the others have a group. */
function FontField({ place, fonts, old }: { place: string; fonts: string[]; old: unknown }) {
  const { edits } = useDraft();
  const named = typeof old === "string" && !(place in edits) ? old : null;
  return (
    <PickField
      label={c.font}
      place={named === null ? place : place.replace(/\.family$/, "")}
      saves={place}
      options={fonts.map((f) => ({ id: f, label: f }))}
      none={copy.standard}
    />
  );
}

const FilmFields = ({
  part,
  pictures,
  speed,
}: {
  part: "day" | "night";
  pictures: string;
  speed: string;
}) => (
  <>
    <NumberField label={pictures} place={`dayNight.${part}.totalFrames`} />
    <NumberField label={speed} place={`dayNight.${part}.framesPerSecond`} />
  </>
);
