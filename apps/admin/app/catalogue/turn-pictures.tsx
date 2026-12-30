"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import {
  madeOf,
  makePictures,
  onMade,
  problemOf,
  type PictureCar,
} from "../../lib/car-pictures/queue";
import type { TurnPictures } from "../../lib/car-pictures/turn";
import { carsCopy as copy } from "./copy";
import { editCopy as edit } from "./edit/copy";
import { useLater, type PicturesPromise } from "./use-later";
import { useMark } from "./use-mark";
import { Quiet } from "./view-parts";

// The pictures an interaction's button sits on, as the configurator shows them: the car turning in one
// colour, stopped where each end of the button's way is, with the button marked. Never a drawn car: when a
// picture can't be had, its frame says why.

const c = copy.setup.turn;

export interface Turning {
  brandKey: string;
  modelKey: string;
  /** The colour and trim it turns in, by the configurator's own ids. */
  colour: string | null;
  trim: string | null;
}

export interface Spot {
  end: string;
  frame: number;
  x: number;
  y: number;
}

type Later = TurnPictures | null;

/** null: still being asked. */
function useTurn(promise: Promise<TurnPictures>): Later {
  const [pictures, setPictures] = useState<Later>(null);
  useEffect(() => {
    let here = true;
    void promise.then((answer) => here && setPictures(answer));
    return () => {
      here = false;
    };
  }, [promise]);
  return pictures;
}

export function TurnPictures({
  later,
  car,
  spots,
  name,
  maker,
  onMove,
}: {
  later: Promise<TurnPictures>;
  car: Turning;
  spots: readonly Spot[];
  /** The interaction. */
  name: string;
  /** May have a missing one made. */
  maker: boolean;
  /** Moves a mark, in the form. Without it a mark is only shown. */
  onMove?: (end: string, x: number, y: number) => void;
}) {
  const turn = useTurn(later);
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {spots.map((spot) => (
        <li key={spot.end} className="flex min-w-0 flex-col gap-1">
          <OnePicture
            turn={turn}
            car={car}
            spot={spot}
            name={name}
            maker={maker}
            onMove={onMove && ((x, y) => onMove(spot.end, x, y))}
          />
          <span className="text-xs">
            <strong className="font-semibold">{spot.end}</strong>{" "}
            <span className="text-admin-ink-muted">{c.picture(spot.frame)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function OnePicture({
  turn,
  car: { brandKey, modelKey, colour, trim },
  spot: { end, frame, x, y },
  name,
  maker,
  onMove,
}: {
  turn: Later;
  car: Turning;
  spot: Spot;
  name: string;
  maker: boolean;
  onMove: ((x: number, y: number) => void) | undefined;
}) {
  const look = turn?.kind === "ok" ? turn.look : null;
  const kept = turn?.kind === "ok" ? turn.urls[frame] : undefined;
  const wanted: PictureCar | null = look
    ? { brandKey, modelKey, turn: { look, frame, colour, trim } }
    : null;
  const made = useSyncExternalStore(
    onMade,
    () => (wanted ? madeOf([wanted]) : null),
    () => null,
  );
  const problem = useSyncExternalStore(
    onMade,
    () => (wanted ? problemOf(wanted) : null),
    () => null,
  );
  useEffect(() => {
    if (maker && look && !kept)
      makePictures([{ brandKey, modelKey, turn: { look, frame, colour, trim } }]);
  }, [maker, look, kept, brandKey, modelKey, frame, colour, trim]);
  const [broken, setBroken] = useState<string | null>(null);

  const src = kept ?? made;
  const shown = src && broken !== src ? src : null;
  const why = shown
    ? null
    : turn && turn.kind !== "ok"
      ? c.problems[turn.kind]
      : src
        ? c.problems.failed
        : problem
          ? c.problems[problem]
          : turn && !maker
            ? c.notMade
            : null;
  return (
    <div
      data-turn-picture={shown ? "picture" : why ? "none" : "waiting"}
      aria-busy={!shown && !why}
      className="bg-admin-well border-admin-line relative flex aspect-video items-center justify-center overflow-hidden rounded-md border"
    >
      {shown ? (
        <>
          {/* A plain <img>: the address answers only this person, so Next's image service can't fetch it. */}
          <img
            src={shown}
            alt={c.alt(name, end, frame)}
            width={640}
            height={360}
            loading="lazy"
            decoding="async"
            onError={() => setBroken(shown)}
            className="absolute inset-0 size-full object-cover"
          />
          <Mark end={end} name={name} x={x} y={y} onMove={onMove} />
        </>
      ) : why ? (
        <p className="text-admin-ink-muted px-4 text-center text-xs">{why}</p>
      ) : (
        <p className="text-admin-ink-muted text-xs motion-safe:animate-pulse">
          {turn ? c.making : c.asking}
        </p>
      )}
    </div>
  );
}

const MARK =
  "border-admin-ink bg-admin-panel text-admin-ink flex size-7 items-center justify-center rounded-full border-2 text-xs font-bold";
const PLACED = "absolute flex -translate-1/2 items-center justify-center rounded-full";

/** Where the button is. In the form it can be moved: it looks the same, and takes a finger's width. */
function Mark({
  end,
  name,
  x,
  y,
  onMove,
}: Pick<Spot, "end" | "x" | "y"> & {
  name: string;
  onMove: ((x: number, y: number) => void) | undefined;
}) {
  const move = useMark(onMove, x, y);
  const at = { left: `${x}%`, top: `${y}%` };
  if (!move)
    return (
      <span aria-hidden="true" data-spot={end} className={PLACED} style={at}>
        <span className={MARK}>{end}</span>
      </span>
    );
  const { held, ...handlers } = move;
  return (
    <button
      type="button"
      data-spot={end}
      // Said again as it moves: the name ends with where it is.
      aria-label={`${edit.mark(end, name)}: ${edit.markAt(x, y)}`}
      className={`${PLACED} focus-visible:outline-admin-focus size-11 touch-none focus-visible:outline-2 focus-visible:outline-offset-2 ${held ? "cursor-grabbing" : "cursor-grab"}`}
      style={at}
      {...handlers}
    >
      <span className={MARK}>{end}</span>
    </button>
  );
}

/** Whether these pictures are of a protected car, as today's server says. */
export function TurnProtection({ later, side }: { later: PicturesPromise; side: string }) {
  const pictures = useLater(later);
  const known = pictures?.kind === "ok" ? pictures.sides[side]?.protected : undefined;
  return (
    <Quiet>
      {c.staffOnly}
      {known === true ? ` ${c.protected}` : pictures && known === undefined ? ` ${c.unknown}` : ""}
    </Quiet>
  );
}
