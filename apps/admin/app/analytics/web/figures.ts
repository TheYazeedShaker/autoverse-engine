import { changeOf, type Change } from "../figures";
import { nameOf } from "../words";
import type { WebRows } from "./posthog";
import { webCopy as copy } from "./copy";

// PostHog's rows as the page's figures. Pure.

export type Kind = "brochure" | "showroom";

export interface PageFigures {
  key: string;
  /** The page's address, without the site. */
  path: string;
  name: string;
  /** Whose brochure it is, or where the page is. */
  detail: string | null;
  visits: number;
  visitors: number;
  configurator: number;
  gallery: number;
  buttons: number;
  change: Change;
}

/** Anyone can send PostHog an event, so a name from one is cut to a name's length. */
const short = (text: string) => (text.length > 80 ? `${text.slice(0, 80)}…` : text);

const NOTHING = { visits: 0, visitors: 0, configurator: 0, gallery: 0, buttons: 0 };

/** A brand's address: a word of up to three letters is an acronym ("fxa-qx" → "FXA QX"). */
export const brandName = (id: string) =>
  id
    .split("-")
    .map((word) => (word.length <= 3 ? word.toUpperCase() : nameOf(word, "model")))
    .join(" ");

/** What page an address is (the showcase's own routes); null for one it doesn't have. */
export function pageOf(
  kind: Kind,
  path: string,
  model: string | null,
): { name: string; detail: string | null } | null {
  const car = (slug: string) => short(model || nameOf(slug, "model"));
  if (kind === "brochure") {
    const [, brand, slug] = /^\/brands\/([a-z0-9-]+)(?:\/([a-z0-9-]+))?$/.exec(path) ?? [];
    if (brand)
      return slug
        ? { name: car(slug), detail: brandName(brand) }
        : { name: brandName(brand), detail: copy.brandPage };
    const old = /^\/brochure-v3\/([a-z0-9-]+)$/.exec(path)?.[1];
    return old ? { name: car(old), detail: null } : null;
  }
  const slug = /^\/brochure\/([a-z0-9-]+)$/.exec(path)?.[1];
  if (slug) return { name: car(slug), detail: copy.showroomBrochure };
  const fixed = {
    "/": copy.home,
    "/compare": copy.compare,
    "/configurator": copy.configuratorPage,
  };
  const name = Object.hasOwn(fixed, path) ? fixed[path as keyof typeof fixed] : null;
  return name ? { name, detail: null } : null;
}

type VisitRow = WebRows["admin_page_visits"][number];
const numbers = ([, , visits, visitors, configurator, gallery, buttons]: VisitRow) => ({
  visits,
  visitors,
  configurator,
  gallery,
  buttons,
});

/** A page type's own totals (a visit to three brochures is one visit here) and its pages. */
export function pagesOf(kind: Kind, rows: WebRows["admin_page_visits"], comparable: boolean) {
  const at = (scope: string, period: VisitRow[1]) => {
    const row = rows.find((r) => r[0] === scope && r[1] === period);
    return row ? numbers(row) : NOTHING;
  };
  const [now, before] = [at(kind, "now"), at(kind, "before")];
  const pages: PageFigures[] = rows.flatMap((r) => {
    const [scope, period, , , , , , model] = r;
    if (period !== "now" || !scope.startsWith(`${kind} `)) return [];
    const path = scope.slice(kind.length + 1);
    const page = pageOf(kind, path, model);
    const figures = numbers(r);
    if (!page || figures.visits === 0) return [];
    const change = changeOf(figures.visits, at(scope, "before").visits, comparable);
    return [{ key: scope, path, ...page, ...figures, change }];
  });
  return {
    now,
    pages: pages.sort((a, b) => b.visits - a.visits || a.name.localeCompare(b.name)),
    visitsChange: changeOf(now.visits, before.visits, comparable),
    visitorsChange: changeOf(now.visitors, before.visitors, comparable),
  };
}

export function sectionsOf(
  kind: Kind,
  rows: WebRows["admin_page_sections"],
  visits: number,
): { name: string; visits: number; share: number | null }[] {
  return rows
    .filter(([k, , period]) => k === kind && period === "now")
    .map(([, section, , reached]) => ({
      name: short(nameOf(section, "model")),
      visits: reached,
      // A visit can cross into the period with its page already open, so never more than all of them.
      share: visits > 0 ? Math.min(100, Math.round((reached / visits) * 1000) / 10) : null,
    }))
    .sort((a, b) => b.visits - a.visits);
}

/** Where a button leads, without a number, an address or anything after the page's path. */
export function leadsTo(href: string): string {
  if (href === "") return copy.samePage;
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return copy.unknown;
  }
  if (url.protocol === "tel:") return copy.phone;
  if (url.protocol === "mailto:") return copy.email;
  if (/(^|\.)(wa\.me|whatsapp\.com)$/.test(url.hostname)) return copy.whatsapp;
  if (url.protocol !== "https:" && url.protocol !== "http:") return copy.unknown;
  return short(`${url.hostname.replace(/^www\./, "")}${url.pathname === "/" ? "" : url.pathname}`);
}

export function buttonsOf(rows: WebRows["admin_page_buttons"], comparable: boolean) {
  const all = new Map<
    string,
    { key: string; label: string; to: string; now: number; before: number }
  >();
  for (const [, cta, href, period, clicks] of rows) {
    const to = leadsTo(href);
    // A phone or email button's label is its kind already.
    const label = cta === "" ? copy.unnamed : short(cta.charAt(0).toUpperCase() + cta.slice(1));
    const key = `${label} → ${to}`;
    const row = all.get(key) ?? { key, label, to, now: 0, before: 0 };
    row[period] += clicks;
    all.set(key, row);
  }
  return [...all.values()]
    .filter((b) => b.now > 0)
    .map((b) => ({ ...b, change: changeOf(b.now, b.before, comparable) }))
    .sort((a, b) => b.now - a.now || a.key.localeCompare(b.key));
}

/** The devices or countries of the visits; an unnamed one is "" and last. */
export function audienceOf(what: "device" | "country", rows: WebRows["admin_page_audience"]) {
  const mine = rows
    .filter(([name]) => name.startsWith(`${what} `))
    .map(([name, visits]) => ({ name: name.slice(what.length + 1), visits }))
    .filter((r) => r.visits > 0);
  // Nothing but unnamed ones: the events don't carry it.
  if (mine.every((r) => r.name === "")) return [];
  const total = mine.reduce((n, r) => n + r.visits, 0);
  return mine
    .map((r) => ({ ...r, share: Math.round((r.visits / total) * 1000) / 10 }))
    .sort((a, b) => Number(a.name === "") - Number(b.name === "") || b.visits - a.visits);
}
