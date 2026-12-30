import { pickTab } from "@autoverse/ui";

// The System page's three parts, in the address: `/system?tab=alerts`.

export const TABS = ["configurators", "alerts", "n-gen"] as const;
export type SystemTab = (typeof TABS)[number];

export type SearchParams = Record<string, string | string[] | undefined>;

export const parseTab = (params: SearchParams) => pickTab(params.tab, TABS) as SystemTab;

/** Where a line of "Wrong now" leads: its tab, and the part of it that says more. */
export const PLACES = {
  checks: "configurators",
  speed: "configurators",
  emails: "alerts",
  "sign-ins": "n-gen",
} as const satisfies Record<string, SystemTab>;
export type Place = keyof typeof PLACES;

export const systemHref = (tab: SystemTab) => (tab === TABS[0] ? "/system" : `/system?tab=${tab}`);
export const placeHref = (place: Place) => `${systemHref(PLACES[place])}#${place}`;
