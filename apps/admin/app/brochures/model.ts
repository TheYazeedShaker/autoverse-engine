import { PAGE_ADDRESS, type OpenBrochure } from "../../lib/brochures/open-list";
import { BROCHURE_PARTS } from "../../lib/brochures/parts";
import { type BrochureRow } from "../../lib/brochures/read";
import type { CatalogueCar, CarSide } from "../../lib/cars/directory";
import { pictureUrl } from "../../lib/car-pictures/names";
import type { Pictures } from "../../lib/car-pictures/store";
import { marketName } from "../../lib/shell/markets";
import { nameOf } from "../analytics/words";
import { carsHref } from "../catalogue/query";
import { brochuresCopy as copy } from "./copy";
import type { Line } from "./line";
import { brochureHrefOf, type Filter } from "./query";

// The database's rows and the brochure site's own list as the page's lines: one for each car and market.
// Pure. A brochure is live when it was published, or when the site draws it from its own files; the second
// can also have a new version in progress, and then the line says both.

export interface Sources {
  rows: readonly BrochureRow[];
  open: readonly OpenBrochure[];
  cars: readonly CatalogueCar[];
  sides: readonly CarSide[];
  /** The person can open the Catalogue. */
  linked: boolean;
  market: string | null;
  /** The brochure site, and the current admin. */
  site: string | null;
  admin: string | null;
  editor: boolean;
  /** Visits by a page's address; null when they aren't known. */
  visits: ReadonlyMap<string, number> | null;
  /** Use of each car's configurator, "<brand>/<model>": the cars nobody has started are in its order. */
  used: ReadonlyMap<string, number> | null;
  /** Each brochure's own page here is switched on. */
  pages?: boolean;
  /** The cars' small pictures; null: every car is drawn. */
  pictures?: Pictures | null;
}

const plain = (text: string | null | undefined) =>
  (text ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

interface Joined {
  row: BrochureRow;
  open: OpenBrochure | null;
}

/** The site's list on the rows: its own ids are the brochures', with the market often in the brand's. */
function join({ rows, open, cars, sides }: Sources): Joined[] {
  const brandOf = (row: BrochureRow) => [
    plain(row.brand_key),
    ...cars.filter((c) => c.id === row.model_id).map((c) => plain(c.brand.slug)),
    ...sides.filter((s) => s.id === row.model_id).map((s) => plain(s.brandKey)),
  ];
  const same = (row: BrochureRow, entry: OpenBrochure) =>
    [row.page_model, row.model_key].some((m) => m && plain(m) === plain(entry.model)) &&
    (row.page_brand === entry.brand ||
      brandOf(row).some((b) => b !== "" && plain(entry.brand).startsWith(b)));
  const joined: Joined[] = rows.map((row) => ({
    row,
    open: open.find((e) => e.market === row.market_code && same(row, e)) ?? null,
  }));
  for (const entry of open) {
    if (joined.some((j) => j.open === entry)) continue;
    // A car the database has only in another market, or one it doesn't have at all: it is live all the same.
    const mine = rows.filter((r) => same(r, entry));
    const ids = new Set(mine.map((r) => r.model_id));
    const [first] = ids.size === 1 ? mine : [];
    joined.push({
      open: entry,
      row: {
        model_id: first?.model_id ?? null,
        market_code: entry.market,
        brand_key: first?.brand_key ?? null,
        model_key: first?.model_key ?? null,
        state: "none",
        published_at: null,
        changed_since: false,
        page_brand: entry.brand,
        page_model: entry.model,
        missing: [],
        sections_without_headline: 0,
        photo_count: 0,
        figures_confirmed: 0,
        figures_waiting: 0,
      },
    });
  }
  return joined;
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function missingWords(row: BrochureRow, live: boolean, work: boolean): string {
  if (live && !work) return copy.nothing;
  if (row.missing.length === 0) return copy.nothingFound;
  if (row.state === "none" && row.missing.length === BROCHURE_PARTS.length) return copy.everything;
  const parts = row.missing.map((p) => copy.parts[p]).join(", ");
  return live ? `${copy.inNewVersion}${parts}` : capital(parts);
}

const RANK: Record<Filter, number> = { work: 0, published: 1, down: 2, none: 3 };

export function linesOf(from: Sources): Line[] {
  const { cars, sides, linked, market, site, admin, editor, visits, used } = from;
  const { pages = false, pictures = null } = from;
  const carById = new Map(cars.map((c) => [c.id, c]));
  const brandByKey = new Map(
    sides.flatMap((s) => (s.brand ? [[s.brandKey, s.brand] as const] : [])),
  );
  const useOf = (id: string | null) =>
    sides
      .filter((s) => s.id === id)
      .reduce((sum, s) => sum + (used?.get(`${s.brandKey}/${s.modelKey}`) ?? 0), 0);

  return join(from)
    .filter(({ row }) => market === null || row.market_code === market)
    .map(({ row, open }) => {
      const car = row.model_id ? carById.get(row.model_id) : undefined;
      const brandKey = row.brand_key ?? row.page_brand ?? "";
      const brand = car?.brand ??
        brandByKey.get(brandKey) ?? { slug: brandKey, name: nameOf(brandKey, "brand") };
      const published = row.state === "published";
      const live = published || open !== null;
      const work = !published && row.state === "in_progress";
      const state: Filter = live
        ? "published"
        : work
          ? "work"
          : row.state === "taken_down"
            ? "down"
            : "none";
      const address = published ? `/brands/${row.page_brand}/${row.page_model}` : open?.address;
      const page = address && PAGE_ADDRESS.test(address) ? address : null;
      const label =
        work || row.changed_since || row.state === "taken_down"
          ? editor
            ? copy.continue
            : copy.draft
          : state === "none" && editor
            ? copy.start
            : null;
      const mine = sides
        .filter((s) => row.model_id !== null && s.id === row.model_id)
        .map((s) => ({ s, here: s.markets.includes(row.market_code ?? "") }))
        .sort((a, b) => Number(b.here) - Number(a.here))
        .map(({ s }) => ({ brandKey: s.brandKey, modelKey: s.modelKey }));
      const [picture = null] = pictures
        ? mine.flatMap((c) => pictureUrl(pictures, c.brandKey, c.modelKey) ?? [])
        : [];
      const line: Line = {
        key: [row.model_id, row.market_code, brandKey, row.model_key, row.page_model].join(" "),
        name: car?.name ?? nameOf(row.model_key ?? row.page_model ?? "", "model"),
        carHref: linked && car ? carsHref({ car: car.id }) : null,
        brand: brand.slug,
        brandName: brand.name,
        brandHref:
          linked && (car || brandByKey.has(brandKey)) ? carsHref({ brand: brand.slug }) : null,
        market: row.market_code,
        marketName: row.market_code ? marketName(row.market_code) : copy.table.noMarket,
        state,
        earlier: live && !published,
        work,
        changed: row.changed_since,
        missing: missingWords(row, live, work),
        lacks: row.missing,
        detail: work
          ? [
              row.sections_without_headline > 0 && copy.headlines(row.sections_without_headline),
              row.figures_waiting > 0 && copy.waiting(row.figures_waiting),
            ]
              .filter(Boolean)
              .join(" · ")
          : "",
        visits: page && visits ? (visits.get(page) ?? 0) : null,
        visitsHref: page && visits && car ? `/analytics?period=30d&car=${car.id}&tab=visits` : null,
        openHref: page && site ? `${site}${page}` : null,
        // One nobody has started has nothing to show there yet.
        pageHref:
          pages && state !== "none"
            ? brochureHrefOf(row.brand_key, row.market_code, row.page_model)
            : null,
        edit:
          label && admin && row.brand_key && row.model_key
            ? {
                label,
                href: `${admin}/admin/brochures#/${encodeURIComponent(row.brand_key)}/models/${encodeURIComponent(row.model_key)}`,
              }
            : null,
        used: used && useOf(row.model_id),
        picture,
        cars: mine,
      };
      return { line, use: useOf(row.model_id) };
    })
    .sort(
      (a, b) =>
        (a.line.work ? 0 : RANK[a.line.state]) - (b.line.work ? 0 : RANK[b.line.state]) ||
        (a.line.state === "none" ? b.use - a.use : 0) ||
        a.line.brandName.localeCompare(b.line.brandName, "en") ||
        a.line.name.localeCompare(b.line.name, "en", { numeric: true }) ||
        a.line.marketName.localeCompare(b.line.marketName, "en"),
    )
    .map(({ line }) => line);
}
