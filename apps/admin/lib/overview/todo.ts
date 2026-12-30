import type { Line as BrochureLine } from "../../app/brochures/line";
import { brochuresHref } from "../../app/brochures/query";
import { carsHref } from "../../app/catalogue/query";
import { lastsUntil, manyFailed, neverUsed, runningOut } from "../../app/analytics/ngen/figures";
import { ngenHref } from "../../app/analytics/ngen/query";
import type { NgenView } from "../../app/analytics/ngen/view";
import { lastsWords } from "../../app/analytics/ngen/words";
import { percent } from "../../app/analytics/words";
import type { CatalogueCar } from "../../app/catalogue/groups";
import type { ClientRow } from "../../app/clients/read";
import { isOver, overWords, type ClientLimit } from "../../app/clients/limits";
import { byWhatEndsFirst, SHOWS, standing, type Show } from "../../app/clients/words";
import { needsWork } from "../../app/finance/model";
import { financeHref } from "../../app/finance/query";
import type { InvoiceRow } from "../../app/finance/read";
import { whereHref } from "../../app/distribution/query";
import { TYPE_WORDS } from "../../app/leads/lead-words";
import { shortDay } from "../../app/leads/inbox/when";
import { leadsHref } from "../../app/leads/query";
import type { LeadFigures } from "../../app/leads/rows";
import { PLATFORM_ROLES, type StaffArea } from "../auth/roles";
import { overviewCopy as copy } from "./copy";

// "Your list": what needs doing, for a role. A role only chooses which lines are asked for; each line is
// made of a read the signed-in person may call, so a line nobody gave the facts for is not there. Each
// links to the page that lists what it counts. Pure.

export type Todo =
  | "tokens"
  | "unfinished"
  | "pictures"
  | "websites"
  | "waiting"
  | "broken"
  | "over"
  | "openTrial"
  | "ending"
  | "client"
  | "price"
  | "arabic"
  | "brochures"
  | "invoices"
  // The new Overview's own (roles.ts).
  | "unofficial"
  | "noBrochure"
  | "unused";
type Role = (typeof PLATFORM_ROLES)[number];

/** Each role's list, the most urgent first. */
export const LISTS: Record<Role, readonly Todo[]> = {
  superadmin: [
    "waiting",
    "broken",
    "invoices",
    "tokens",
    "unfinished",
    "over",
    "openTrial",
    "ending",
    "price",
    "brochures",
    "pictures",
  ],
  ops: [
    "waiting",
    "broken",
    "tokens",
    "unfinished",
    "openTrial",
    "ending",
    "client",
    "price",
    "pictures",
    "websites",
  ],
  sales: ["waiting", "tokens", "over", "client", "ending", "price"],
  marketing: ["waiting", "brochures", "price", "arabic"],
  finance: ["invoices", "tokens", "openTrial", "ending"],
  tech: ["broken", "unfinished", "pictures", "websites"],
  artist: ["arabic"],
  advisor: ["tokens", "over", "openTrial", "ending", "price"],
  hr: [],
  read_only: [],
};

/** Where a line's facts come from: an area the person can't open leaves its lines out. */
export const AREA_OF: Record<Todo, StaffArea> = {
  tokens: "analytics",
  unfinished: "analytics",
  waiting: "leads",
  broken: "system",
  over: "clients",
  openTrial: "clients",
  ending: "clients",
  client: "clients",
  price: "catalogue",
  arabic: "catalogue",
  pictures: "protection",
  websites: "distribution",
  brochures: "brochures",
  invoices: "finance",
  unofficial: "catalogue",
  noBrochure: "brochures",
  unused: "analytics",
};

/** Whose list is shown: anyone's for an owner who asks, and otherwise only the person's own. */
export function listFor(mine: Role, asked: unknown): Role {
  if (mine !== "superadmin") return mine;
  return PLATFORM_ROLES.find((r) => r === asked) ?? mine;
}

export interface Facts {
  /** Today in Cairo. */
  today: string;
  leads: LeadFigures | null;
  clients: readonly ClientRow[] | null;
  /** What each client uses against its plan. */
  limits: readonly ClientLimit[] | null;
  cars: readonly CatalogueCar[] | null;
  brochures: readonly BrochureLine[] | null;
  invoices: readonly InvoiceRow[] | null;
  /** The websites on no list, the one that shows our cars most first. */
  newSites: readonly string[] | null;
  /** N-Gen's last seven days; null where its figures aren't shown. */
  ngen: Pick<NgenView, "clients" | "failed" | "totals" | "today"> | null;
}

export interface TodoLine {
  key: Todo;
  count: number;
  title: string;
  detail: string | null;
  href: string;
}

const NAMED = 3;
const named = (names: readonly string[]) =>
  copy.detail.and(names.slice(0, NAMED), Math.max(0, names.length - NAMED));

function carsLine(
  cars: Facts["cars"],
  need: "price" | "client" | "arabic" | "broken" | "unprotected",
) {
  const mine = (cars ?? []).filter((c) => c.needs.includes(need));
  const names = mine.map((c) => `${c.brandName} ${c.name}`);
  const [only] = mine;
  return {
    count: mine.length,
    names: named(names),
    href: only && mine.length === 1 ? carsHref({ car: only.id }) : carsHref({ need }),
  };
}

function clientsLine(rows: readonly ClientRow[], show: Show) {
  const [only] = rows;
  return {
    count: rows.length,
    href: only && rows.length === 1 ? `/clients?client=${only.org_id}` : `/clients?show=${show}`,
  };
}

const MAKERS: Record<Todo, (facts: Facts) => Omit<TodoLine, "key" | "title">> = {
  waiting: ({ leads }) => {
    const lead = leads?.longest;
    // What was asked for and where, never who asked.
    const what =
      lead &&
      [
        `${lead.brand.name}${lead.car ? ` ${lead.car.name}` : ""}${lead.type ? `, ${TYPE_WORDS[lead.type].label.toLowerCase()}` : ""}`,
        lead.city,
      ]
        .filter(Boolean)
        .join(", ");
    const say = leads?.waiting === 1 ? copy.detail.since : copy.detail.longest;
    return {
      count: leads?.waiting ?? 0,
      detail: lead && what ? say(what, shortDay(lead.at)) : null,
      href: leadsHref({ status: "new" }),
    };
  },
  broken: ({ cars }) => {
    const { names, ...line } = carsLine(cars, "broken");
    return { ...line, detail: names };
  },
  arabic: ({ cars }) => {
    const { names, ...line } = carsLine(cars, "arabic");
    return { ...line, detail: names };
  },
  client: ({ cars }) => {
    const { count, href } = carsLine(cars, "client");
    return { count, href, detail: copy.detail.client };
  },
  price: ({ cars }) => {
    const { count, href } = carsLine(cars, "price");
    return { count, href, detail: copy.detail.price((cars ?? []).length - count) };
  },
  tokens: ({ ngen }) => {
    const soon = ngen ? runningOut(ngen.clients, ngen.today) : [];
    const [first] = soon;
    return {
      count: soon.length,
      detail:
        ngen && first?.client.name
          ? copy.detail.tokens(
              first.client.name,
              lastsWords(lastsUntil(first.client, ngen.today)).until,
            )
          : null,
      href: ngenHref({ client: soon.length === 1 ? first?.client.id : null }),
    };
  },
  unfinished: ({ ngen }) => {
    const why = new Map<string, number>();
    for (const f of ngen?.failed ?? []) if (f.why) why.set(f.why, (why.get(f.why) ?? 0) + 1);
    const [most] = [...why].sort((a, b) => b[1] - a[1]);
    return {
      count: ngen && manyFailed(ngen.totals) ? ngen.totals.failed : 0,
      detail: ngen
        ? copy.detail.unfinished(
            percent(ngen.totals.failedShare),
            ngen.totals.asked,
            most?.[0] ?? null,
          )
        : null,
      href: ngenHref({ days: 7 }),
    };
  },
  pictures: ({ cars }) => {
    // Always the filtered list, also for one car: the work is done car by car from there.
    const { names, count } = carsLine(cars, "unprotected");
    return { count, detail: names, href: carsHref({ need: "unprotected" }) };
  },
  // A new version of a live page is one to finish too, as on the Brochures page.
  brochures: ({ brochures }) => {
    const mine = (brochures ?? []).filter((b) => b.work);
    return {
      count: mine.length,
      detail: named(mine.map((b) => `${b.brandName} ${b.name}, ${b.marketName}`)),
      href: brochuresHref({ state: "work" }),
    };
  },
  // How many, never how much: the amounts are on the Finance page.
  invoices: ({ invoices, today }) => {
    const mine = (invoices ?? []).filter((r) => needsWork(r, today));
    const drafts = mine.filter((r) => r.status === "draft").length;
    return {
      count: mine.length,
      detail: copy.detail.invoices(drafts, mine.length - drafts),
      href: financeHref("invoices", "todo"),
    };
  },
  // Found online and not confirmed: every price the car has.
  unofficial: ({ cars }) => {
    const mine = (cars ?? []).filter(
      (c) => c.prices.length > 0 && c.prices.every((p) => !p.official),
    );
    return { count: mine.length, detail: copy.detail.unofficial, href: carsHref({}) };
  },
  // The cars nobody has started are in the order of their use on that page.
  noBrochure: ({ brochures }) => {
    const mine = (brochures ?? []).filter((b) => b.state === "none" && !b.work);
    return {
      count: mine.length,
      detail: named(mine.map((b) => `${b.brandName} ${b.name}`)),
      href: brochuresHref({ state: "none" }),
    };
  },
  unused: ({ ngen }) => {
    const mine = (ngen?.clients ?? []).filter(neverUsed);
    return {
      count: mine.length,
      detail: named(mine.flatMap((c) => c.name ?? [])) || null,
      href: ngenHref({ client: mine.length === 1 ? mine[0]?.id : null }),
    };
  },
  websites: ({ newSites }) => ({
    count: newSites?.length ?? 0,
    detail: copy.detail.websites(named(newSites ?? [])),
    href: whereHref({ show: "new" }),
  }),
  // Somebody to talk to about a bigger plan, or an exception to give.
  over: ({ clients, limits }) => {
    const past = (limits ?? []).filter(isOver);
    const mine = (clients ?? []).filter((c) => past.some((l) => l.org_id === c.org_id));
    const [first] = mine;
    return {
      ...clientsLine(mine, "over"),
      detail:
        first && mine.length === 1
          ? copy.detail.over(first.name, overWords(past.filter((l) => l.org_id === first.org_id)))
          : named(mine.map((c) => c.name)),
    };
  },
  openTrial: ({ clients, today }) => {
    const open = (clients ?? []).filter((c) => SHOWS["open-trial"](c, today));
    const names = open.map((c) => c.name);
    return {
      ...clientsLine(open, "open-trial"),
      detail: copy.detail.openTrial(named(names)),
    };
  },
  ending: ({ clients, today }) => {
    const dates = (c: ClientRow) => ({ ...c, status: c.subscription_status });
    const due = (clients ?? []).filter((c) => SHOWS.ending(c, today));
    const first = byWhatEndsFirst(
      due.map((row) => ({ row })),
      today,
    )[0]?.row;
    return {
      ...clientsLine(due, "ending"),
      detail: first
        ? copy.detail.first(first.name, standing(dates(first), today).note ?? "")
        : null,
    };
  },
};

/** The role's lines that count something, from what could be read. */
export const linesFor = (role: Role, facts: Facts) => linesOf(LISTS[role], facts);

export function linesOf(keys: readonly Todo[], facts: Facts): TodoLine[] {
  return keys.flatMap((key) => {
    const line = MAKERS[key](facts);
    return line.count > 0
      ? [{ key, title: copy.todo[key][line.count === 1 ? 0 : 1], ...line }]
      : [];
  });
}

export interface MostUsedCar {
  id: string;
  name: string;
  brand: string;
  /** In words, when one market is chosen and the visits are of several. */
  markets: string | null;
  used: number;
}

const TOP = 6;

export function mostUsed(cars: readonly CatalogueCar[]): MostUsedCar[] {
  return cars
    .flatMap((c) =>
      c.used
        ? [
            {
              id: c.id,
              name: c.name,
              brand: c.brandName,
              markets: c.sides.find((s) => s.shared)?.marketName ?? null,
              used: c.used,
            },
          ]
        : [],
    )
    .sort((a, b) => b.used - a.used || a.name.localeCompare(b.name, "en"))
    .slice(0, TOP);
}
