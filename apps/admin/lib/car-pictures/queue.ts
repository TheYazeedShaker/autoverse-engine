import { MAKE_RESULTS, pictureName, pictureUrl, type MakeResult, type TurnFrame } from "./names";

// The pictures being made, for the whole visit: a page adds the cars it lists without one, and they are
// made one after another while the person goes on. Moving to another page neither stops nor repeats it.
// Nothing here is a timer. The server logs how each went, with its reason. A list doesn't say when one
// couldn't be made, because the car is drawn in its place; the Interactions tab does (problemOf).

export interface PictureCar {
  brandKey: string;
  modelKey: string;
  /** One picture of its turn instead of its first view, with the colour and trim it turns in. */
  turn?: TurnFrame & { colour: string | null; trim: string | null };
}
const nameOf = (car: PictureCar) => pictureName(car.brandKey, car.modelKey, car.turn);

/** Why one isn't there. */
export type Problem = Exclude<MakeResult, "made">;

/** Those that couldn't be made, by file name: not asked for again until the browser tab is closed. */
const SKIP = "car-pictures-skip";
const waiting = new Map<string, PictureCar>();
const made = new Map<string, string>();
const skipped = new Set<string>();
const problems = new Map<string, Problem>();
const listeners = new Set<() => void>();
let running = false;

function readSkipped() {
  try {
    const kept: unknown = JSON.parse(sessionStorage.getItem(SKIP) ?? "[]");
    if (Array.isArray(kept)) for (const name of kept) skipped.add(String(name));
  } catch {
    // No session storage: remembered until the page is loaded again.
  }
}
function skip(name: string) {
  skipped.add(name);
  try {
    sessionStorage.setItem(SKIP, JSON.stringify([...skipped]));
  } catch {
    // As above.
  }
}

/** null: no answer that says how it went (signed out, cut off). By hand: Zod would weigh more than the page's limit. */
async function make({ brandKey, modelKey, turn }: PictureCar): Promise<MakeResult | null> {
  try {
    const response = await fetch("/catalogue/picture/make", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        brand: brandKey,
        model: modelKey,
        turn: turn && { frame: turn.frame, colour: turn.colour, trim: turn.trim },
      }),
      redirect: "error",
    });
    const answer: unknown = await response.json();
    const said = typeof answer === "object" && answer && "result" in answer ? answer.result : null;
    return MAKE_RESULTS.find((r) => r === said) ?? null;
  } catch {
    return null;
  }
}

async function run() {
  running = true;
  for (const [name, car] of waiting) {
    // It stays in the list while it is being made, so a page that lists it again doesn't ask twice.
    const result = await make(car);
    waiting.delete(name);
    if (result === "made") {
      const url = pictureUrl(
        new Map([[name, Date.now().toString(36)]]),
        car.brandKey,
        car.modelKey,
        car.turn,
      );
      if (url) made.set(name, url);
      for (const tell of listeners) tell();
      continue;
    }
    problems.set(name, result ?? "failed");
    // Busy and not connected say nothing about this car, so a later page may ask for it again.
    if (result !== "busy" && result !== "not_connected") skip(name);
    // Every other one would get the same answer now.
    if (result !== "none" && result !== "failed" && result !== "changed") {
      for (const other of waiting.keys()) problems.set(other, result ?? "failed");
      waiting.clear();
    }
    for (const tell of listeners) tell();
  }
  running = false;
}

/** Have these made, unless they are already, are waiting, or couldn't be. */
export function makePictures(cars: readonly PictureCar[]) {
  readSkipped();
  for (const car of cars) {
    const name = nameOf(car);
    if (!name || made.has(name)) continue;
    if (skipped.has(name)) {
      // Asked for before the page was loaded again: only that it couldn't be made is still known.
      if (!problems.has(name)) problems.set(name, "failed");
      continue;
    }
    problems.delete(name);
    waiting.set(name, car);
  }
  for (const tell of listeners) tell();
  if (!running && waiting.size > 0) void run();
}

/** The picture made during this visit for the first of these that has one. */
export function madeOf(cars: readonly PictureCar[]): string | null {
  for (const car of cars) {
    const url = made.get(nameOf(car) ?? "");
    if (url) return url;
  }
  return null;
}

/** Why this one couldn't be made; null while it is made, waits, or is there. */
export const problemOf = (car: PictureCar): Problem | null =>
  problems.get(nameOf(car) ?? "") ?? null;

export function onMade(tell: () => void) {
  listeners.add(tell);
  return () => void listeners.delete(tell);
}
