import type { CarMap } from "../../lib/cars/car-map";
import { clip } from "../../lib/overview/words";
import { marketName } from "../../lib/shell/markets";
import { list } from "../catalogue/words";
import { countryName, nameOf, shiftDays } from "./words";
import { systemCopy as copy } from "./copy";
import type { CheckRow, CheckState, ClientRow, ProblemLine, QuestionLine, SignInRow } from "./rows";
import type { Place } from "./query";
import type { AlertRow, DailyRow, FailingRow, OpenRow, SignInsAnswer } from "./read";
import { when } from "./words";

// The answers as the page's rows. Pure. Checks and problems are kept by the configurator's own ids; the
// Catalogue's names and links are found for them, and a car it doesn't have is named by its ids.

export interface Named {
  id: string | null;
  name: string;
  under: string;
}

export interface Names {
  of: (brandKey: string, modelKey: string) => Named;
  /** Every configurator the Catalogue knows. */
  sides: { brandKey: string; modelKey: string }[];
}

export function namesFrom(map: CarMap): Names {
  const sides = map.state === "ok" ? map.sides : [];
  const cars = new Map(map.state === "ok" ? map.cars.map((c) => [c.id, c]) : []);
  const byKey = new Map(sides.map((s) => [`${s.brandKey}/${s.modelKey}`, s]));
  return {
    sides,
    of(brandKey, modelKey) {
      const side = byKey.get(`${brandKey}/${modelKey}`);
      const car = side && cars.get(side.id);
      return {
        id: side?.id ?? null,
        name: car?.name ?? side?.modelName ?? nameOf(modelKey, "model"),
        under: [
          car?.brand.name ?? side?.brandName ?? nameOf(brandKey, "brand"),
          side && list(side.markets.map(marketName)),
        ]
          .filter(Boolean)
          .join(" · "),
      };
    },
  };
}

export interface NowLine {
  key: string;
  label: string;
  note: string;
  /** Where the page says more. */
  place: Place;
}

const carIn = (names: Names) => (r: { brand_id: string | null; model_id: string | null }) => {
  if (r.brand_id === null || r.model_id === null) return copy.now.aCar;
  const { name, under } = names.of(r.brand_id, r.model_id);
  const [brand, market] = under.split(" · ");
  return [`${brand} ${name}`, market].filter(Boolean).join(", ");
};

/** Each open problem, to be answered. */
export const problemLines = (rows: readonly OpenRow[], names: Names, now: Date): ProblemLine[] =>
  rows.map((r) => ({
    id: r.id,
    label: copy.now.kinds[r.kind](carIn(names)(r)),
    since: when(r.at, now),
  }));

/** What is wrong now: what doesn't work, then the server, then what looks unusual. */
export function wrongNow(
  failing: readonly FailingRow[],
  open: readonly OpenRow[],
  names: Names,
  now: Date,
): NowLine[] {
  const c = copy.now;
  const nameOfCar = carIn(names);
  const same = (r: OpenRow, f: FailingRow) =>
    r.kind === "pictures" && r.brand_id === f.brand_id && r.model_id === f.model_id;
  const down = failing.map((f): NowLine => {
    // The open problem knows when it began; a streak of one only knows its newest check.
    const began = open.find((r) => same(r, f));
    return {
      key: `down ${f.brand_id}/${f.model_id}`,
      label: c.down(nameOfCar(f)),
      note: began ? c.downSince(when(began.at, now)) : c.downLast(when(f.since, now)),
      place: "checks",
    };
  });
  const rest = open
    .filter((r) => !failing.some((f) => same(r, f)))
    .map((r, i): NowLine => ({
      key: `${r.kind} ${i}`,
      label: c.kinds[r.kind](nameOfCar(r)),
      note: c.since(when(r.at, now)),
      place: r.kind === "problems" ? "speed" : "checks",
    }))
    .sort((a, b) => Number(b.place === "speed") - Number(a.place === "speed"));
  return [...down, ...rest];
}

/** The last `days` Cairo days, oldest first, for each configurator: what is down first, then what
 * failed a check (the most first), then the rest. */
export function checkRows(
  daily: readonly DailyRow[],
  failing: readonly FailingRow[] | null,
  names: Names,
  today: string,
  days: number,
): CheckRow[] {
  const key = (r: { brand_id: string; model_id: string }) => `${r.brand_id}/${r.model_id}`;
  const down = new Set((failing ?? []).map(key));
  const all = Array.from({ length: days }, (_, i) => shiftDays(today, i - days + 1));
  const checked = new Set(daily.map(key));
  const unchecked = names.sides
    .map((s) => ({ brand_id: s.brandKey, model_id: s.modelKey, days: [] }))
    .filter((r) => !checked.has(key(r)));
  const rank: Record<CheckState, number> = { failing: 0, working: 1, unchecked: 2 };
  return [...daily, ...unchecked]
    .map((r): CheckRow => {
      const byDay = new Map(r.days.map((d) => [d.day, d]));
      const checks = r.days.reduce((n, d) => n + d.checks, 0);
      const ok = r.days.reduce((n, d) => n + d.ok, 0);
      return {
        key: key(r),
        ...names.of(r.brand_id, r.model_id),
        state:
          failing === null ? null : down.has(key(r)) ? "failing" : checks ? "working" : "unchecked",
        days: all.map((day) => {
          const d = byDay.get(day);
          return !d || d.checks === 0 ? "none" : d.ok === d.checks ? "good" : "bad";
        }),
        checks,
        failed: checks - ok,
        // Rounded down: 100% is only ever every check.
        passed: checks ? Math.floor((1000 * ok) / checks) / 10 : null,
      };
    })
    .sort(
      (a, b) =>
        rank[a.state ?? "working"] - rank[b.state ?? "working"] ||
        (a.passed ?? 101) - (b.passed ?? 101) ||
        `${a.under} ${a.name}`.localeCompare(`${b.under} ${b.name}`, "en", { numeric: true }),
    );
}

export const alertRows = (alerts: readonly AlertRow[], now: Date) =>
  alerts.map((a) => ({
    id: a.id,
    level: a.level,
    title: a.title,
    body: a.body && clip(a.body),
    when: when(a.at, now),
    read: a.read,
  }));

type Person = Pick<
  SignInsAnswer["sign_ins"][number],
  "email" | "known" | "staff" | "country" | "city" | "org_id" | "org"
>;

const c = copy.nGen;
const who = (p: Person) => p.email ?? (p.staff ? c.staff : p.known ? c.known : c.stranger);
const place = (p: Person) =>
  [p.city, p.country && countryName(p.country)].filter(Boolean).join(", ") || c.noPlace;

export function questionLines(answer: SignInsAnswer, now: Date): QuestionLine[] {
  return answer.questions.map((q, i) => ({
    key: `${i}`,
    signOut: q.flag === "country" && q.country !== null && q.known && !q.staff && q.org_id !== null,
    ask: { at: q.at, flag: q.flag, country: q.country },
    label: q.flag === "country" ? c.flags.country(who(q), place(q)) : c.flags[q.flag](who(q)),
    note: [
      q.org,
      q.flag === "country" && q.expected.length > 0
        ? c.expected(q.expected.map(countryName).join(", "))
        : null,
      c.times(q.times, when(q.at, now)),
    ]
      .filter(Boolean)
      .join(" · "),
  }));
}

export const signInRows = (answer: SignInsAnswer, clients: boolean, now: Date): SignInRow[] =>
  answer.sign_ins.map((s, i) => ({
    key: `${i}`,
    person: who(s),
    client: s.org ?? (s.org_id ? c.aClient : null),
    clientHref: clients && s.org && s.org_id ? `/clients?client=${s.org_id}` : null,
    from: place(s),
    when: when(s.at, now),
    status:
      s.flag && !s.review
        ? "asks"
        : s.review === "signed_out"
          ? "signedOut"
          : s.review === "fine"
            ? "fine"
            : s.kind,
  }));

export const clientRows = (answer: SignInsAnswer, clients: boolean): ClientRow[] =>
  answer.clients.flatMap((o) =>
    o.name === null
      ? []
      : [
          {
            id: o.id,
            name: o.name,
            href: clients ? `/clients?client=${o.id}` : null,
            countries: o.countries.map(countryName),
            codes: o.countries,
          },
        ],
  );
