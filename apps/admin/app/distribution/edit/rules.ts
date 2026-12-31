import type { LiveSites } from "../../../lib/live/read";
import type { SiteState } from "../query";
import { covers, stateOf } from "../states";
import type { Change, WebsiteRequest } from "./contract";

// What can be done to a website, from the lists the page was drawn with. Pure. The configurator server decides
// again: what is said here is only so nobody is offered something it would refuse.

type Names = Record<"ours" | "allowed" | "blocked", string[]>;
export interface SiteLists extends Names {
  enforced: boolean;
  /** Each website's opens in the last 30 days, in every market; null when they couldn't be read. */
  opens: Record<string, number> | null;
}
export const listsOf = (
  { enforced, ours, allowed, blocked }: LiveSites,
  opens: SiteLists["opens"],
): SiteLists => ({ enforced, ours, allowed: allowed.map((a) => a.host), blocked, opens });

/** One change that is offered, with what the question before it says. */
export interface Offer extends WebsiteRequest {
  /** Opens in the last 30 days of everything it covers; null when they aren't known. */
  opens: number | null;
  /** Where it stands once this is done: another name on a list can still cover it. */
  after: SiteState;
}

/** The longest name on a list that covers a website: the one that decides, and the one to take off. */
const entryFor = (list: readonly string[], host: string) =>
  list.filter((listed) => covers(listed, host)).sort((a, b) => b.length - a.length)[0];

const bare = (host: string) => host.replace(/^www\./, "");

/** Blocking this name would take an allowed website under it along, so it isn't offered. */
const coversAllowed = (website: string, { allowed }: Names) =>
  allowed.some((listed) => listed !== website && covers(website, listed));

function after(change: Change, website: string, { ours, allowed, blocked }: Names): SiteState {
  const without = (list: string[]) => list.filter((listed) => listed !== website);
  return stateOf(website, {
    ours,
    allowed:
      change === "allow"
        ? [...allowed, website]
        : change === "stop_allowing"
          ? without(allowed)
          : allowed,
    blocked:
      change === "block"
        ? [...blocked, website]
        : change === "unblock"
          ? without(blocked)
          : blocked,
  });
}

function offer(change: Change, website: string, lists: SiteLists): Offer {
  return {
    change,
    website,
    was: { allowed: lists.allowed.includes(website), blocked: lists.blocked.includes(website) },
    opens:
      lists.opens &&
      Object.entries(lists.opens).reduce((n, [host, o]) => n + (covers(website, host) ? o : 0), 0),
    after: after(change, website, lists),
  };
}

/** The changes for one website of a list, the likeliest first; none for our own. */
export function offersFor(host: string, state: SiteState | null, lists: SiteLists): Offer[] {
  const make = (change: Change, website: string | undefined) =>
    website === undefined || (change === "block" && coversAllowed(website, lists))
      ? []
      : [offer(change, website, lists)];
  switch (state) {
    case "new":
      return [...make("allow", bare(host)), ...make("block", bare(host))];
    case "allowed":
      return [
        ...make("block", bare(host)),
        ...make("stop_allowing", entryFor(lists.allowed, host)),
      ];
    case "blocked":
      return make("unblock", entryFor(lists.blocked, host));
    default:
      return [];
  }
}

const LABEL = "[a-z0-9](?:[a-z0-9-]*[a-z0-9])?";
const WEBSITE = new RegExp(`^${LABEL}(?:\\.${LABEL})+$`);

/** A website as it was typed or pasted, read the way the configurator server reads it; null for none. */
export function readWebsite(typed: string): string | null {
  const host = (
    typed
      .trim()
      .toLowerCase()
      .replace(/^[a-z][a-z0-9+.-]*:\/\//, "")
      .replace(/^[^/@]*@/, "")
      .split(/[/?#]/)[0] ?? ""
  )
    .split(":")[0]
    ?.replace(/\.+$/, "")
    .replace(/^www\./, "");
  return host && host.length <= 253 && WEBSITE.test(host) && !/^[\d.]+$/.test(host) ? host : null;
}

export type Typed =
  { offer: Offer } | { wrong: "website" | "already" | "blocked" | "ours" | "covers" };

/** A typed website to allow or block, or why it can't be. */
export function typedOffer(change: "allow" | "block", typed: string, lists: SiteLists): Typed {
  const website = readWebsite(typed);
  if (!website) return { wrong: "website" };
  if (lists.ours.some((own) => covers(website, own) || covers(own, website)))
    return { wrong: "ours" };
  if (change === "allow" && entryFor(lists.blocked, website)) return { wrong: "blocked" };
  if (entryFor(change === "allow" ? lists.allowed : lists.blocked, website))
    return { wrong: "already" };
  if (change === "block" && coversAllowed(website, lists)) return { wrong: "covers" };
  return { offer: offer(change, website, lists) };
}
