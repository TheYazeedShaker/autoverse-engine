import { countryName, nameOf, num } from "../../analytics/words";
import { daysIn, monthBefore, monthName } from "./month";
import type { CarFigures, Figures, NgenFigures, ReportCar } from "./shape";
import { english, type ReportWords } from "./words-en";

// What a report says, worked out from its figures by fixed rules: its first sentence, the lines under it, its main
// numbers and its email. Nothing here is written by a machine that guesses, and nothing compares small numbers in
// percent: 3 visits more could read as "+100%".

/** Two numbers are compared in percent when both are at least this; else in plain counts. The database's own limit too. */
export const ENOUGH = 50;

/** As the database checks an email and a note. */
export const LENGTHS = { subject: 200, line: 300, lines: 6, note: 600 } as const;

export interface Kpi {
  label: string;
  value: string;
  meta?: string;
  tone?: "success" | "error";
}
export interface Story {
  title: string;
  lead: string;
  kpis: Kpi[];
  subject: string;
  lines: string[];
}

type Against = { words: string; way: "up" | "down" | "same" };

/** Two months in a row, and how long each is. */
export interface Months {
  than: string;
  days: readonly [now: number, before: number];
}
export const monthsOf = (month: string): Months => ({
  than: monthName(monthBefore(month)),
  days: [daysIn(month), daysIn(monthBefore(month))],
});

/** In percent, or null where only the two numbers can be said. Months of different lengths: a day against a day. */
export function percentOf(now: number, before: number, { days }: Months): number | null {
  if (Math.min(now, before) < ENOUGH) return null;
  const was = (before / days[1]) * days[0];
  return Math.round((100 * (now - was)) / was);
}

/** A number against the month before's; null when that month can't be compared. */
export function against(
  now: number,
  before: number | null,
  months: Months,
  w: ReportWords = english,
): Against | null {
  if (before === null) return null;
  const { than, days } = months;
  const percent = percentOf(now, before, months);
  const perDay = percent !== null && days[0] !== days[1];
  if (now === before && !perDay) return { words: w.against.same(than), way: "same" };
  if (percent === 0) return { words: w.against.about(than, perDay), way: "same" };
  const up = percent === null ? now > before : percent > 0;
  const by = percent === null ? num(Math.abs(now - before)) : `${num(Math.abs(percent))}%`;
  return {
    words: (up ? w.against.more : w.against.fewer)(by, than, perDay),
    way: up ? "up" : "down",
  };
}

const tone = (a: Against | null): Pick<Kpi, "tone"> =>
  a?.way === "up" ? { tone: "success" } : a?.way === "down" ? { tone: "error" } : {};
const meta = (words: string | null | undefined): Pick<Kpi, "meta"> =>
  words ? { meta: words } : {};
const sentence = (text: string, a: Against | null) => `${text}${a ? `, ${a.words}` : ""}.`;

/** Its brand and its own name. A name that has the brand in it already doesn't say it twice. */
export const carName = (car: ReportCar) =>
  (car.name ?? `${nameOf(car.brand, "brand")} ${nameOf(car.model, "model")}`).replace(
    /^(.+?) \1(?= )/i,
    "$1",
  );
/** Each car's name; two that would read the same in a list also say their brand's id. */
export function carNames(cars: readonly ReportCar[]): (car: ReportCar) => string {
  const key = (car: ReportCar) => `${carName(car)} ${car.market ?? ""}`;
  const seen = new Map<string, number>();
  for (const car of cars) seen.set(key(car), (seen.get(key(car)) ?? 0) + 1);
  return (car) =>
    (seen.get(key(car)) ?? 0) > 1
      ? `${carName(car)} (${nameOf(car.brand, "brand")})`
      : carName(car);
}
/** The market of each car is said only when they differ. */
export const severalMarkets = (cars: readonly ReportCar[]) =>
  new Set(cars.map((c) => c.market)).size > 1;
export const marketOf = (car: ReportCar) =>
  car.market ? countryName(car.market.toUpperCase()) : null;

/** The cars somebody used, most used first. */
export const usedCars = (cars: CarFigures) =>
  (cars.list ?? [])
    .filter((c) => c.used > 0)
    .sort((a, b) => b.used - a.used || carName(a).localeCompare(carName(b), "en"));

/** The one car used more than any other, when there is more than one to choose from. */
function topCar(cars: CarFigures): { name: string; used: number } | null {
  const [one, two] = usedCars(cars);
  if (!one || !two || one.used === two.used) return null;
  const market = severalMarkets(cars.list ?? []) ? marketOf(one) : null;
  const name = carNames(cars.list ?? [])(one);
  return { name: market ? `${name} in ${market}` : name, used: one.used };
}

export interface Named {
  key: string;
  name: string;
  n: number;
}

/** "Others" and "Not known": no name of their own. */
export const isRest = (row: Named) => row.key.startsWith(" ");

/**
 * Names with their numbers, most first: two ids that read the same are one, what is past `most` joins "other", and
 * "other" and what nobody knows come last.
 */
export function named(
  map: Readonly<Record<string, number>> | undefined,
  nameFor: (id: string) => string,
  words: { other: string; unknown: string },
  most = 6,
): Named[] {
  const all = new Map<string, Named>();
  let [other, unknown] = [0, 0];
  for (const [id, n] of Object.entries(map ?? {})) {
    if (n <= 0) continue;
    const name = id === "other" ? "" : id === "unknown" ? null : nameFor(id).trim() || null;
    if (name === null) unknown += n;
    else if (name === "") other += n;
    else {
      const key = name.toLocaleLowerCase("en");
      all.set(key, { key, name: all.get(key)?.name ?? name, n: (all.get(key)?.n ?? 0) + n });
    }
  }
  const rows = [...all.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, "en"));
  other += rows.splice(most).reduce((sum, r) => sum + r.n, 0);
  if (other > 0) rows.push({ key: " other", name: words.other, n: other });
  if (unknown > 0) rows.push({ key: " unknown", name: words.unknown, n: unknown });
  return rows;
}

const topPicture = (ngen: NgenFigures, w: ReportWords) => {
  const [one, two] = named(ngen.cars, (car) => car, w.names).filter((r) => !isRest(r));
  return one && two && one.n > two.n ? w.lead.pictured(one.name) : null;
};

/** One line of an email: no control character, and never too long for the database. */
const plain = (text: string, max: number) =>
  text
    .replace(/\p{Cc}+/gu, " ")
    .slice(0, max)
    .trim();

export function storyOf(month: string, { cars, ngen }: Figures, w: ReportWords = english): Story {
  const [name, months] = [monthName(month), monthsOf(month)];
  const { than } = months;
  const quiet = cars !== null && cars.days === undefined;
  const pictures = ngen && against(ngen.pictures, ngen.pictures_before, months, w);
  const kpis: Kpi[] = [];
  const lines: string[] = [];
  // Its team's work leads when nobody used a car.
  const byCars = cars !== null && (cars.used > 0 || !ngen || ngen.pictures === 0);

  const wasWords = (before: number) =>
    `${w.lead.was(before, than)}${before < ENOUGH ? ` ${w.lead.small}` : ""}`;

  if (cars) {
    const used = against(cars.used, cars.used_before, months, w);
    const drives =
      cars.test_drives === null
        ? null
        : against(cars.test_drives, cars.test_drives_before, months, w);
    kpis.push({
      label: w.kpi.used,
      value: num(cars.used),
      ...meta(used?.words),
      ...(quiet ? {} : tone(used)),
    });
    if (cars.seen !== null && !ngen) {
      const oneIn = cars.used > 0 ? Math.round(cars.seen / cars.used) : 0;
      kpis.push({
        label: w.kpi.seen,
        value: num(cars.seen),
        ...meta(oneIn > 1 ? w.kpi.oneIn(oneIn) : null),
      });
    }
    if (cars.seconds !== null) {
      const by =
        cars.seconds_before === null
          ? null
          : Math.round(cars.seconds) - Math.round(cars.seconds_before);
      kpis.push({
        label: w.kpi.time,
        value: w.time(cars.seconds),
        ...meta(
          by === null
            ? null
            : by === 0
              ? w.against.same(than)
              : (by > 0 ? w.against.longer : w.against.shorter)(Math.abs(by), than),
        ),
      });
    }
    if (cars.test_drives !== null)
      kpis.push({
        label: w.kpi.drives,
        value: num(cars.test_drives),
        ...meta(drives?.words),
        ...(quiet ? {} : tone(drives)),
      });
    const top = topCar(cars);
    if (!byCars) lines.push(w.lead.nobody);
    else if (quiet && cars.used_before !== null) lines.push(wasWords(cars.used_before));
    if (top) lines.push(w.lead.topIn(top.name, top.used));
    if (cars.test_drives) lines.push(sentence(w.lead.drives(cars.test_drives), drives));
  }
  if (ngen && cars)
    kpis.push({
      label: w.kpi.ngen,
      value: num(ngen.pictures),
      ...meta(pictures?.words),
      ...tone(pictures),
    });
  else if (ngen) {
    kpis.push(
      {
        label: w.kpi.pictures,
        value: num(ngen.pictures),
        ...meta(pictures?.words),
        ...tone(pictures),
      },
      { label: w.kpi.tokens, value: num(ngen.tokens) },
      { label: w.kpi.people, value: num(ngen.people) },
    );
  }

  const leads: (string | null)[] = [];
  let title: string;
  if (cars && byCars) {
    const used = against(cars.used, cars.used_before, months, w);
    title = quiet
      ? w.title.quiet(cars.used, name)
      : `${w.title.used(cars.used, name)}${used ? `, ${used.words}` : ""}`;
    const top = topCar(cars);
    if (quiet && cars.used_before !== null) leads.push(wasWords(cars.used_before));
    else if (top) leads.push(w.lead.top(top.name));
    if (cars.test_drives !== null && !quiet)
      leads.push(
        sentence(
          w.lead.drives(cars.test_drives),
          cars.test_drives === 0
            ? null
            : against(cars.test_drives, cars.test_drives_before, months, w),
        ),
      );
    if (ngen && ngen.pictures > 0) lines.push(sentence(w.lead.pictures(ngen.pictures), pictures));
  } else if (ngen) {
    title = `${w.title.pictures(ngen.pictures, name)}${pictures && ngen.pictures > 0 ? `, ${pictures.words}` : ""}`;
    const pictured = topPicture(ngen, w);
    const left = ngen.left !== null && ngen.left > 0 ? w.lead.left(ngen.left) : null;
    leads.push(pictured, left);
    // The tokens aren't in the email: they have moved by the time it is read.
    if (pictured) lines.unshift(pictured);
  } else title = w.title.nothing(name);

  return {
    title,
    lead: leads.filter(Boolean).join(" "),
    kpis,
    // The email's list has the month first, so the client finds it among the others.
    subject: plain(
      `${name}: ${title.replace(` in ${name}`, "").replace(`A quiet ${name}: `, "")}`,
      LENGTHS.subject,
    ),
    lines: (lines.length > 0 ? lines : [w.lead.open])
      .slice(0, LENGTHS.lines)
      .map((line) => plain(line, LENGTHS.line)),
  };
}

/** Of a month that is still running: its days so far, against nothing. */
export function soFar({ format, cars, ngen }: Figures): Figures {
  return {
    format,
    cars: cars && {
      ...cars,
      used_before: null,
      seconds_before: null,
      test_drives_before: null,
      days_before: null,
      list: cars.list?.map((c) => ({ ...c, used_before: null })) ?? null,
    },
    ngen: ngen && { ...ngen, pictures_before: null },
  };
}
