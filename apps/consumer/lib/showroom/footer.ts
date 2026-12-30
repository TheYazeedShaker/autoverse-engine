import { z } from "zod";
import type { Logger } from "../log";
import type { CatalogSnapshot } from "./catalog-schema";
import type { Bilingual } from "./loader";

// The footer's data (SPEC-component-footer): the brand-market's own presentation fields. Pure apart from
// the logger. The database only checks that the two link fields are lists, so each entry is checked here,
// strictly, before any of it reaches an href. One bad entry is left out and logged; it never costs the
// brand its page.

/** At most this many of each: a footer, not a site map. */
const MAX_COLUMNS = 2;
const MAX_LINKS = 8;
const MAX_SOCIAL = 8;

const label = z.string().trim().min(1).max(60);

/** The address as the browser would read it, or null. Only the schemes named, never javascript: or data:. */
function safeHref(value: string, schemes: readonly string[]): string | null {
  // A browser drops tabs and line breaks inside a scheme, so none is allowed anywhere.
  if (value.length > 500 || /\s/.test(value) || !URL.canParse(value)) return null;
  const url = new URL(value);
  if (!schemes.includes(url.protocol)) return null;
  // https://name:password@host reads as one site and opens another.
  return url.username || url.password ? null : url.href;
}
const href = (...schemes: string[]) =>
  z.string().transform((value, ctx) => {
    const safe = safeHref(value, schemes);
    if (safe) return safe;
    ctx.addIssue({ code: "custom", message: "unsafe href" });
    return z.NEVER;
  });

const Link = z.strictObject({
  label_en: label,
  label_ar: label,
  href: href("https:", "mailto:", "tel:"),
});
const Column = z.strictObject({ title_en: label, title_ar: label, links: z.array(z.unknown()) });
const Social = z.strictObject({ label, href: href("https:") });

export interface FooterLink {
  label: Bilingual;
  href: string;
}

export interface ShowroomFooter {
  headline: Bilingual | null;
  description: Bilingual | null;
  /** One line, e.g. the cities the brand is in. */
  cities: Bilingual | null;
  /** As it is dialled: a number or a short code. */
  hotline: { label: string; href: string } | null;
  email: { label: string; href: string } | null;
  columns: { title: Bilingual; links: FooterLink[] }[];
  social: { label: string; href: string }[];
}

/** Both languages or nothing: a half-translated footer never shows. */
function pair(en: string | null, ar: string | null): Bilingual | null {
  return en?.trim() && ar?.trim() ? { en: en.trim(), ar: ar.trim() } : null;
}

export function buildFooter(snapshot: CatalogSnapshot, log: Logger): ShowroomFooter {
  const { market, brand } = snapshot;
  let dropped = 0;
  const keep = <T>(schema: z.ZodType<T>, items: readonly unknown[], most: number): T[] => {
    const good = items.flatMap((item) => {
      const read = schema.safeParse(item);
      return read.success ? [read.data] : [];
    });
    dropped += items.length - Math.min(good.length, most);
    return good.slice(0, most);
  };

  const columns = keep(Column, market.footer_link_columns, MAX_COLUMNS)
    .map((column) => ({
      title: { en: column.title_en, ar: column.title_ar },
      links: keep(Link, column.links, MAX_LINKS).map((link) => ({
        label: { en: link.label_en, ar: link.label_ar },
        href: link.href,
      })),
    }))
    .filter((column) => column.links.length > 0);
  const social = keep(Social, market.social_links, MAX_SOCIAL);

  const digits = market.hotline?.replace(/[^0-9+]/g, "") ?? "";
  const hotline =
    market.hotline && /^\+?[0-9]{3,20}$/.test(digits)
      ? { label: market.hotline, href: `tel:${digits}` }
      : null;
  if (market.hotline && !hotline) dropped += 1;
  const email =
    market.contact_email &&
    /^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(market.contact_email)
      ? { label: market.contact_email, href: `mailto:${market.contact_email}` }
      : null;
  if (market.contact_email && !email) dropped += 1;

  if (dropped > 0) log("warn", "showroom_footer_dropped", { brand: brand.slug, count: dropped });
  return {
    headline: pair(market.footer_tagline_en, market.footer_tagline_ar),
    description: pair(market.footer_description_en, market.footer_description_ar),
    cities: pair(market.cities_en, market.cities_ar),
    hotline,
    email,
    columns,
    social,
  };
}

/** The country's name in the page's language, e.g. "Egypt". The code itself if it has none. */
export function countryName(code: string, lang: "en" | "ar"): string {
  return new Intl.DisplayNames([lang], { type: "region", fallback: "code" }).of(code) ?? code;
}
