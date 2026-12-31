import type { LiveSites } from "../../../lib/live/read";
import type { SiteState } from "../query";
import { covers } from "../model";
import type { Change, WebsiteRequest } from "./contract";

// What can be done to a website, from the lists the page was drawn with. Pure. The configurator server decides
// again: what is said here is only so nobody is offered something it would refuse.

export interface SiteLists {
  enforced: boolean;
  ours: string[];
  allowed: string[];
  blocked: string[];
}
export const listsOf = ({ enforced, ours, allowed, blocked }: LiveSites): SiteLists => ({
  enforced,
  ours,
  allowed: allowed.map((a) => a.host),
  blocked,
});

/** One change that is offered, with what the question before it says. */
export interface Offer extends WebsiteRequest {
  /** Opens in the last 30 days of the website it is offered on; null when they aren't known. */
  opens: number | null;
  /** Unblocked, it is allowed again; else it is on no list. */
  allowedAfter: boolean;
}

/** The longest name on a list that covers a website: the one that decides, and the one to take off. */
const entryFor = (list: readonly string[], host: string) =>
  list.filter((listed) => covers(listed, host)).sort((a, b) => b.length - a.length)[0];

const bare = (host: string) => host.replace(/^www\./, "");

function offer(
  change: Change,
  website: string,
  lists: SiteLists,
  opens: number | null = null,
): Offer {
  return {
    change,
    website,
    was: { allowed: lists.allowed.includes(website), blocked: lists.blocked.includes(website) },
    opens,
    allowedAfter: entryFor(lists.allowed, website) !== undefined,
  };
}

/** The changes for one website of a list, the likeliest first; none for our own. */
export function offersFor(
  host: string,
  state: SiteState | null,
  lists: SiteLists,
  opens: number | null = null,
): Offer[] {
  const make = (change: Change, website: string | undefined) =>
    website === undefined ? [] : [offer(change, website, lists, opens)];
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

export type Typed = { offer: Offer } | { wrong: "website" | "already" | "blocked" | "ours" };

/** A typed website to allow or block, or why it can't be. */
export function typedOffer(change: "allow" | "block", typed: string, lists: SiteLists): Typed {
  const website = readWebsite(typed);
  if (!website) return { wrong: "website" };
  if (lists.ours.some((own) => covers(website, own) || covers(own, website)))
    return { wrong: "ours" };
  if (change === "allow" && entryFor(lists.blocked, website)) return { wrong: "blocked" };
  if (entryFor(change === "allow" ? lists.allowed : lists.blocked, website))
    return { wrong: "already" };
  return { offer: offer(change, website, lists) };
}
