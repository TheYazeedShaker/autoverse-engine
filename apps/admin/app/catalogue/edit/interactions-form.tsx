"use client";

import { useEffect, useState } from "react";
import type { TurnPictures as Turn } from "../../../lib/car-pictures/turn";
import { carsCopy } from "../copy";
import { TurnPictures, type Turning } from "../turn-pictures";
import { Fact, Panel, Quiet } from "../view-parts";
import { editCopy as copy } from "./copy";
import { CheckField, Fields, NumberField, PickField, useDraft, valueAt, WordsField } from "./draft";
import { SettingsForm, type Editing } from "./form";
import { MOST_PICTURE, type Choices } from "./rules";

// The Interactions tab's form. The marks are moved on the car's own pictures: with a finger, a mouse, or the
// arrow keys, and the numbers beside them say the same and can be typed.

const c = carsCopy.setup;
const ENDS = ["A", "B"] as const;

export interface InteractionsProps {
  of: Editing;
  /** The kept pictures of the car's turn, in the colour and trim it turns in now. */
  later: Promise<Turn>;
}

export const InteractionsForm = ({ of, later }: InteractionsProps) => (
  <SettingsForm of={of}>
    <InteractionFields
      choices={of.choices}
      car={{ brandKey: of.brandKey, modelKey: of.modelKey }}
      later={later}
    />
  </SettingsForm>
);

const text = (v: unknown) => (typeof v === "string" && v !== "" ? v : null);

function InteractionFields({
  choices,
  car,
  later,
}: {
  choices: Choices;
  car: Pick<Turning, "brandKey" | "modelKey">;
  later: Promise<Turn>;
}) {
  const { now, before } = useDraft();
  const base = (key: string) => text(valueAt(now, `interactionBase.${key}`));
  const turning = { ...car, colour: base("exteriorColorId"), trim: base("gradeId") };
  // The kept pictures are of the look that is live; another one's come with the save.
  const moved =
    turning.colour !== text(before.interactionBase?.exteriorColorId) ||
    turning.trim !== text(before.interactionBase?.gradeId);
  const all = (now.interactions ?? []).flatMap((x) =>
    typeof x === "object" && x !== null && !Array.isArray(x) && typeof x.id === "string"
      ? [{ id: x.id, name: text(x.label) ?? x.id, folder: text(x.folder) }]
      : [],
  );
  return (
    <>
      <Panel title={c.behind} note={c.behindNote}>
        <Fields>
          <PickField
            label={c.colour}
            place="interactionBase.exteriorColorId"
            options={choices.colours}
            none={copy.ownFolder}
          />
          <PickField
            label={c.trim}
            place="interactionBase.gradeId"
            options={choices.trims}
            none={copy.anyTrim}
          />
        </Fields>
        {moved ? <Quiet>{copy.lookChanges}</Quiet> : null}
      </Panel>
      {all.length === 0 ? (
        <Panel title={c.interactions}>
          <Quiet>{c.noInteractions}</Quiet>
        </Panel>
      ) : (
        <div className="text-dense">
          <Quiet>{copy.drag}</Quiet>
        </div>
      )}
      <div className="grid items-start gap-4 xl:grid-cols-2">
        {all.map((one) => (
          <OneInteraction
            key={one.id}
            {...one}
            choices={choices}
            car={moved ? null : turning}
            later={later}
          />
        ))}
      </div>
    </>
  );
}

function OneInteraction({
  id,
  name,
  folder,
  choices,
  car,
  later,
}: {
  id: string;
  name: string;
  folder: string | null;
  choices: Choices;
  /** null: the look is being changed, so there are no pictures of it yet. */
  car: Turning | null;
  later: Promise<Turn>;
}) {
  const { now, set } = useDraft();
  const at = `interactions.${id}`;
  const number = (place: string) => {
    const v = valueAt(now, `${at}.${place}`);
    return typeof v === "number" ? v : null;
  };
  const pictures = useSettled(ENDS.map((_, n) => number(`positions.${n}.frame`)).join(" "));
  const spots = ENDS.flatMap((end, n) => {
    const frame = Number(pictures.split(" ")[n]);
    const [x, y] = [number(`positions.${n}.x`), number(`positions.${n}.y`)];
    return Number.isInteger(frame) && frame >= 1 && frame <= MOST_PICTURE
      ? [{ end, frame, x: x ?? 50, y: y ?? 50 }]
      : [];
  });
  const move = (end: string, x: number, y: number) => {
    const n = end === "A" ? 0 : 1;
    set(`${at}.positions.${n}.x`, x);
    set(`${at}.positions.${n}.y`, y);
  };
  return (
    <Panel title={name}>
      {choices.films && folder && !choices.films.includes(folder) ? (
        <p className="text-admin-warning">{copy.hidden}</p>
      ) : null}
      {car ? (
        <TurnPictures later={later} car={car} spots={spots} name={name} maker onMove={move} />
      ) : null}
      <div className="grid grid-cols-3 items-start gap-3">
        {ENDS.map((end, n) => (
          <Place key={end} end={end} at={`${at}.positions.${n}`} />
        ))}
      </div>
      <div className="grid items-start gap-x-6 gap-y-3 sm:grid-cols-2">
        <WordsField label={copy.label} place={`${at}.label`} />
        {choices.films ? (
          <PickField
            label={c.filmFolder}
            place={`${at}.folder`}
            options={choices.films.map((f) => ({ id: f, label: f }))}
          />
        ) : (
          <dl>
            <Fact label={c.filmFolder}>{folder}</Fact>
          </dl>
        )}
        <NumberField label={copy.showsFrom} place={`${at}.visibleRange.0`} />
        <NumberField label={copy.showsTo} place={`${at}.visibleRange.1`} />
        <NumberField label={c.filmStart} place={`${at}.startFrame`} />
        <NumberField label={c.filmPictures} place={`${at}.totalFrames`} />
        <NumberField label={c.filmSpeed} place={`${at}.framesPerSecond`} />
      </div>
      <CheckField
        label={copy.backwards}
        place={`${at}.reverse`}
        checked={valueAt(now, `${at}.reverse`) !== false}
      />
    </Panel>
  );
}

/** A number once nobody has changed it for a moment, so no picture is made of one half typed. */
function useSettled(value: string): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const wait = setTimeout(() => setSettled(value), 600);
    return () => clearTimeout(wait);
  }, [value]);
  return settled;
}

const Place = ({ end, at }: { end: string; at: string }) => (
  <>
    <NumberField label={copy.pictureOf(end)} place={`${at}.frame`} />
    <NumberField label={copy.across(end)} place={`${at}.x`} step={0.1} />
    <NumberField label={copy.down(end)} place={`${at}.y`} step={0.1} />
  </>
);
