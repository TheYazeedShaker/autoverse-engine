import { many } from "../../../lib/live/words";
import type { Offer } from "./rules";
import type { Change } from "./contract";

/** The words of allowing and blocking a website here. */

const opened = ({ opens }: Offer) =>
  opens ? ` It opened our cars ${many(opens, "time", "times")} in the last 30 days.` : "";

export const sitesCopy = {
  intro:
    "Allow or block a website here. It counts for every brand and market, and visitors get it at once.",
  marketIntro: "Allowing or blocking a website counts for every brand and market.",
  add: "Add a website",
  addTitle: "Add a website",
  addNote: "A website that is allowed can show our cars. One that is blocked can't.",
  website: "Website",
  websiteHint: "Like example.com. Every address under it goes with it.",
  what: "What to do",
  choices: { allow: "Allow it", block: "Block it" },
  next: "Continue",
  wrong: {
    website: "Write the website's name, like example.com.",
    already: "It is on that list already.",
    blocked: "It is blocked. Unblock it in the list first.",
    ours: "This is one of our own addresses. It is always allowed.",
  },
  verbs: {
    allow: "Allow",
    stop_allowing: "Stop allowing",
    block: "Block",
    unblock: "Unblock",
  } satisfies Record<Change, string>,
  of: (verb: string, website: string) => `${verb} ${website}`,
  title: ({ change, website }: Offer) => `${sitesCopy.verbs[change]} ${website}?`,
  consequence: (offer: Offer, enforced: boolean): string => {
    switch (offer.change) {
      case "allow":
        return "It can show our cars from now on, and so can every address under it. For every brand and market.";
      case "block":
        return `Our cars stop opening on it at once, also from a link there. For every brand and market.${opened(offer)}`;
      case "unblock":
        return offer.allowedAfter
          ? "It can show our cars again, because it is still on the allowed list."
          : enforced
            ? "It goes off the blocked list. It still can't show our cars until you allow it."
            : "It goes off the blocked list, and can show our cars again.";
      case "stop_allowing":
        return enforced
          ? `Visitors there see a short message in place of the car, at once. You can allow it again.${opened(offer)}`
          : "It goes off the allowed list. Nothing changes for visitors while that list isn't switched on.";
    }
  },
  done: ({ change, website }: Offer) =>
    ({
      allow: `${website} is allowed.`,
      stop_allowing: `${website} is no longer allowed.`,
      block: `${website} is blocked.`,
      unblock: `${website} is no longer blocked.`,
    })[change],
} as const;

export const sitesFailure = {
  pageOff: "Changing websites here is switched off. Nothing was changed.",
  notAllowed: "Your role can't change this. Nothing was changed.",
  guardFailed: "Your access couldn't be checked. Nothing was changed. Try again.",
  invalid: "That request isn't valid. Nothing was changed.",
  signInAgain: "Your sign-in has expired. Nothing was changed. Sign in again.",
  notReady: "This isn't switched on yet. Nothing was changed.",
  busy: "Too many changes at once. Nothing was changed. Try again in a minute.",
  notAWebsite: "That isn't a website's own name, like example.com. Nothing was changed.",
  changed: "Somebody else changed this website first. Nothing was changed. Look at it again.",
  ours: "That covers one of our own addresses, so it can't be blocked. Nothing was changed.",
  blocked: "It is blocked, so allowing it would do nothing. Unblock it first.",
  full: "That list is full. Take another website off it first. Nothing was changed.",
  notSaved: "It couldn't be saved just now. The list is as it was. Try again.",
  refused: "The configurator didn't take this. Nothing was changed.",
  unconfirmed:
    "No answer came, so we don't know if it was saved. Close this and look at the list before trying again.",
} as const;
