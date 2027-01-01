import type { OpenBrochure } from "../../../lib/brochures/open-list";
import type { BadgeTone } from "../../leads/lead-words";
import type { BrochureIds } from "../query";
import { oneCopy as copy } from "./copy";
import type { DraftAnswer } from "./server";
import type { OnPage, Stored } from "./shape";

// Where one brochure's page stands, in words, and what can be done to it now. Pure.

const DAY = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Cairo",
  day: "numeric",
  month: "short",
  year: "numeric",
});
const CLOCK = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Cairo",
  hour: "2-digit",
  minute: "2-digit",
});
/** "3 Feb 2027", Cairo's day, and with the clock. */
export const dayOf = (at: string) => DAY.format(new Date(at));
export const clockOf = (at: string) => CLOCK.format(new Date(at));
export const momentOf = (at: string) => `${dayOf(at)}, ${clockOf(at)}`;

const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

/** The brochure site's own page for it, whether it shows now or not. */
export function sitePageOf(
  open: readonly OpenBrochure[],
  ids: BrochureIds,
  brands: readonly (string | null | undefined)[],
): OpenBrochure | null {
  return (
    open.find(
      (page) =>
        page.market === ids.market &&
        plain(page.model) === plain(ids.model) &&
        brands.includes(page.brand),
    ) ?? null
  );
}

export type Shows = "published" | "earlier" | "offline" | "down" | "unsure";

/** What somebody who opens the address sees. `site`: undefined when the brochure site couldn't be asked. */
export function showsNow(
  state: Stored["page"]["state"],
  site: OpenBrochure | null | undefined,
): Shows {
  if (state === "published" || state === "offline") return state;
  return site ? "earlier" : site === null ? "down" : "unsure";
}

export const TONES: Record<Shows, BadgeTone> = {
  published: "success",
  earlier: "success",
  offline: "warning",
  down: "neutral",
  unsure: "warning",
};

/** What the browser gets: the dialogs keep it as it was when they opened. */
export interface One {
  ids: BrochureIds;
  /** "Vela 3, UAE" */
  car: string;
  updatedAt: string | null;
  fingerprint: string | null;
  onPage: OnPage | null;
  pageBrand: string | null;
  needsAgreement: boolean;
  published: boolean;
  may: { publish: boolean; putBack: boolean; offline: boolean; earlier: boolean };
}

export function oneOf({
  ids,
  car,
  stored,
  answer,
  site,
}: {
  ids: BrochureIds;
  car: string;
  stored: Stored;
  answer: DraftAnswer;
  site: OpenBrochure | null | undefined;
}): One {
  const draft = answer.kind === "ok" ? answer.draft : null;
  const { state, page_brand: brand, updated_at: updatedAt } = stored.page;
  const shows = showsNow(state, site);
  // The address that is live now decides; what would be made is the next best.
  const pageBrand = brand ?? site?.brand ?? draft?.page_brand ?? null;
  // While one is under way only taking down is offered: it stops it.
  const free = stored.can_publish && stored.under_way === null && draft?.can_publish === true;
  return {
    ids,
    car,
    updatedAt,
    fingerprint: draft?.fingerprint ?? null,
    onPage: draft?.on_page ?? null,
    pageBrand,
    needsAgreement: stored.needs_agreement,
    published: state === "published",
    may: {
      publish: free && draft.fingerprint !== null && draft.problems.length === 0,
      putBack: free,
      offline:
        stored.can_publish &&
        (shows === "published" ||
          // The brochure site goes by the exact id, so a page of its own that is spelled otherwise would stay.
          (pageBrand !== null &&
            (shows === "unsure" ||
              (shows === "earlier" && site?.model === ids.model) ||
              stored.under_way !== null))),
      earlier:
        stored.can_publish && (state === "published" || state === "offline") && Boolean(site),
    },
  };
}

/** The draft is newer than the page that shows. */
export const changedSince = (stored: Stored, answer: DraftAnswer): string | null =>
  answer.kind === "ok" &&
  answer.draft.changed_at !== null &&
  stored.page.state === "published" &&
  stored.page.published_at !== null &&
  Date.parse(answer.draft.changed_at) > Date.parse(stored.page.published_at)
    ? answer.draft.changed_at
    : null;

export function nowWords(shows: Shows, stored: Stored): string {
  const { published_at: up, taken_down_at: down } = stored.page;
  switch (shows) {
    case "published":
      return copy.now.published(up ? momentOf(up) : "");
    case "offline":
      return copy.now.offline(down ? momentOf(down) : "");
    default:
      return copy.now[shows];
  }
}

/** "1,250,000 EGP"; a currency nobody gave is left out. */
export const priceWords = (amount: number | null, currency: string | null): string =>
  amount === null
    ? copy.buying.noPrice
    : [amount.toLocaleString("en"), currency].filter(Boolean).join(" ");

export const quoted = (says: readonly string[]) => says.map((s) => `“${s}”`).join(", ");
