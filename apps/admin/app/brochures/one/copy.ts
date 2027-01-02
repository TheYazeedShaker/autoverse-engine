import type { BrochureAction } from "./shape";

// Every word on one brochure's page.

/** Longest texts about the client's agreement, as the database checks them. */
export const LENGTHS = { by: 120, kept: 500 } as const;

export const oneCopy = {
  back: "← Brochures",
  loading: "Loading the brochure…",
  failures: {
    missing: "A brochure can't be published here yet: the database is waiting for an update.",
    refused: "Your role can't read brochures.",
    not_found: "There is no such brochure.",
    failed: "The brochure couldn't be loaded.",
  },
  states: {
    published: "Published",
    earlier: "Published",
    offline: "Offline",
    down: "Not online",
    unsure: "Not known",
  },
  now: {
    title: "The page",
    published: (day: string) => `Everybody can open it. Published ${day}.`,
    earlier: "Everybody can open it. It is the earlier brochure site's own page.",
    offline: (day: string) => `Nobody can open it. Taken offline ${day}.`,
    down: "Nobody can open it: nothing is published.",
    unsure:
      "Nothing is published from an admin. The earlier brochure site couldn't be asked, so it may still show its own page.",
    changed: (day: string) =>
      `The draft was changed ${day}, after this page was published. Publish to show the new one.`,
    agreement: (by: string, day: string, kept: string) =>
      `The client agreed: ${by}, ${day}. Kept at: ${kept}`,
    open: "Open the page ↗",
    seeDraft: "See the draft ↗",
    draftNote: "The draft opens by a private link that works for 15 minutes.",
    noDraft:
      "The draft couldn't be opened. Try again; if it stays like this, open it in the current admin.",
    edit: "Change it in the current admin ↗",
    notYours: "Only the owner and operations can publish it or take it down.",
  },
  check: {
    title: "Before it goes out",
    ready: "Nothing stops it. Look at the draft, then publish.",
    problems: "It can't be published yet:",
    notes: "Good to know:",
    notMoved:
      "Publishing is still done in the current admin. From here you can see the draft and take the page down.",
    none: "Nothing is filled in for it yet.",
    off: "The configurator server isn't connected for this, so the draft can't be checked. The page can still be taken down.",
    failed:
      "The configurator server didn't answer, so the draft couldn't be checked. Refresh the page to try again. The page can still be taken down.",
    noPrices:
      "The prices couldn't be read, so nobody can say what the page would show. Refresh the page to try again.",
  },
  buying: {
    title: "What it says about buying",
    note: "From today's prices, not from the brochure",
    line: "On the page",
    nothing: "It says nothing about when the car is on sale",
    button: "Its button",
    noButton: "None",
    price: (trim: string) => `Price, ${trim}`,
    noPrice: "No price",
  },
  history: {
    title: "History",
    none: "Nobody has published it from an admin yet.",
    current: "Shows now",
    putBack: "Put this back",
    putBackOf: (day: string) => `Put the version of ${day} back`,
    somebody: "Somebody",
    did: {
      publish: (who: string) => `${who} published it`,
      put_back: (who: string) => `${who} put an older version back`,
      earlier_page: (who: string) => `${who} went back to the earlier page`,
      offline: (who: string) => `${who} took it offline`,
    } satisfies Record<BrochureAction, (who: string) => string>,
    firstShown: (day: string) => `The version of ${day}`,
  },
  underWay: {
    text: (who: string, at: string) =>
      `${who} asked to publish it at ${at}, and it isn't finished. Look again in a minute. After five minutes it counts as not done. Taking the brochure offline stops it.`,
    again: "Look again",
  },
  publish: {
    button: "Publish",
    again: "Publish the draft",
    title: (car: string) => `Publish the ${car} brochure?`,
    note: "Everybody can open the page at once. The page it replaces stays in the history and can be put back.",
    says: (words: string) => `The page will say: ${words}. Publish only if that is true today.`,
    label: "Publish it",
    done: "Published. It can take a minute until everybody sees it.",
  },
  putBack: {
    title: (day: string) => `Put the version of ${day} back?`,
    note: "Everybody sees that version at once, with today's prices. If it says that the car is on sale, put it back only if that is true today. The one that shows now stays in the history.",
    label: "Put it back",
    done: "Put back. It can take a minute until everybody sees it.",
  },
  offline: {
    button: "Take it offline",
    title: (car: string) => `Take the ${car} brochure offline?`,
    note: "Nobody can open the page at its address any more. What is written is kept, and it can be published again.",
    label: "Take it offline",
    done: "Taken offline. It can take a minute until everybody sees it.",
  },
  earlier: {
    button: "Back to the earlier page",
    title: "Go back to the earlier page?",
    note: "The address shows the earlier brochure site's own page again. This version stays in the history and can be put back.",
    label: "Go back to it",
    done: "The earlier page shows again. It can take a minute until everybody sees it.",
  },
  agreement: {
    title: "The client's agreement",
    why: "It is this client's first brochure in this country, so first say who agreed to it in writing.",
    by: "Who agreed at the client",
    on: "On which day",
    kept: "Where the agreement is kept",
    keptHint: "For example: the email of that day, or the folder",
    missing: "Fill this in.",
    notYet: "Not a day to come.",
    long: (max: number) => `At most ${max} characters.`,
  },
} as const;

export const oneFailure = {
  pageOff: "Publishing brochures here is switched off. Nothing was changed.",
  notAllowed:
    "Only the owner and operations can publish a brochure or take one down. Nothing was changed.",
  guardFailed: "Your access couldn't be checked. Nothing was changed. Try again.",
  invalid: "Something in it isn't right. Nothing was changed. Refresh the page and try again.",
  signInAgain: "You were signed out. Nothing was changed. Sign in and try again.",
  notReady: "This isn't switched on yet. Nothing was changed.",
  notConnected: "The configurator server isn't connected. Nothing was published.",
  notMoved: "Publishing is still done in the current admin. Nothing was published.",
  noAnswer: "The configurator server didn't answer. Nothing was published. Try again.",
  notStarted:
    "The configurator server didn't take it. Nothing was published. Wait five minutes, then try again.",
  unconfirmed:
    "Nobody can confirm that this was done. Close this and look at the page before you try again.",
  publishUnknown:
    "Nobody can confirm yet that it was published. Close this and look at the page: its history says so if it was.",
  codes: {
    changed:
      "The draft or a price was changed since you opened this page. Nothing was published. Look at it again, then publish.",
    gone: "There is nothing filled in to publish any more. Nothing was published.",
    unreadable: "The page couldn't be made. Nothing was published. Try again.",
    too_late: "It took too long, so it was stopped. Nothing was published. Try again.",
    superseded: "Somebody took the brochure down meanwhile. Nothing was published.",
    not_whole: "It can't be published:",
  },
  other: "It wasn't published. Look at the page, then try again.",
} as const;

/** The server's own reasons are sentences for a person. */
export function whyRefused(code: string, reasons: readonly string[]): string {
  const why = Object.entries(oneFailure.codes).find(([c]) => c === code)?.[1] ?? oneFailure.other;
  if (code !== "not_whole") return why;
  return reasons.length > 0 ? `${why} ${reasons.slice(0, 5).join(" ")}` : oneFailure.other;
}

export const tooLong = {
  by: oneCopy.agreement.long(LENGTHS.by),
  kept: oneCopy.agreement.long(LENGTHS.kept),
};
