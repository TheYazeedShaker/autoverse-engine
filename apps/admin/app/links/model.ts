// The links we hand out (public.staff_links), as the page shows them. Pure.

export const GROUPS = ["send", "demos", "products", "team"] as const;
export type Group = (typeof GROUPS)[number];
/** What somebody who opens the link meets. */
export const ACCESS = ["open", "password", "sign_in"] as const;
export type Access = (typeof ACCESS)[number];

/** An address we take: https, a website's name, and no port, user or number for a host. As the database's. */
export const WEBSITE = /^https:\/\/([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}([/?#]\S*)?$/i;

export interface StaffLink {
  id: string;
  group: Group;
  name: string;
  /** What it is for, in one line. */
  purpose: string;
  /** Who it is for: "Any client". */
  audience: string;
  /** Language codes. */
  languages: string[];
  url: string;
  access: Access;
  /** Taken down by us. */
  offline: boolean;
  hidden: boolean;
  /** Who sees it, with the owner; null: everybody, or this person isn't told. */
  roles: string[] | null;
  countedAs: string | null;
  /** To send back with a change, exactly as it came. */
  updatedAt: string;
  /** The last check: whether it answered, and when. Null: never checked. */
  check: { ok: boolean; at: string } | null;
}

/** What Analytics' "Our pages" can count a link's visits by. */
export const COUNTED = [
  "website",
  "profile",
  "pitch intro",
  "pitch investor",
  "pricing",
  "brochures",
  "showroom",
] as const;
/** By `countedAs`; one that isn't here isn't counted. */
export type Visits = Record<string, { count: number; href: string }>;

/** A number of links that live on another page: never typed here again. */
export interface OwnLinks {
  group: Group;
  label: string;
  note: string;
  href: string;
  go: string;
}

export type State =
  "works" | "unchecked" | "password" | "sign_in" | "failing" | "offline" | "hidden";

type Stated = Pick<StaffLink, "offline" | "hidden" | "check" | "access">;

export function stateOf(l: Stated): State {
  if (l.hidden) return "hidden";
  if (l.offline) return "offline";
  if (l.check && !l.check.ok) return "failing";
  if (l.access !== "open") return l.access;
  return l.check ? "works" : "unchecked";
}

/** How long a check holds before opening the page asks again, by itself. */
export const DAILY_MS = 24 * 60 * 60 * 1000;

/** Whether the last check is older than this, or there never was one. One that is taken down isn't asked. */
export const isDue = (offline: boolean, checkedAt: string | null, olderThan: number, now: number) =>
  !offline && !(now - Date.parse(checkedAt ?? "") < olderThan);

/** Why it shouldn't be used now; null: nothing against it. */
export function heldBy(l: Stated): "offline" | "failing" | "hidden" | null {
  const state = stateOf(l);
  return state === "offline" || state === "failing" || state === "hidden" ? state : null;
}

/** Whether it may go to somebody outside: never one that is down, hidden or for the team. */
export const maySend = (l: Stated & Pick<StaffLink, "group">) => l.group !== "team" && !heldBy(l);

export const matches = (l: StaffLink, text: string) => {
  const all = `${l.name} ${l.purpose} ${l.audience} ${l.url}`.toLowerCase();
  return text
    .toLowerCase()
    .split(/\s+/)
    .every((word) => all.includes(word));
};

export const whatsAppHref = (l: Pick<StaffLink, "name" | "url">) =>
  `https://wa.me/?text=${encodeURIComponent(`${l.name}: ${l.url}`)}`;
export const emailHref = (l: Pick<StaffLink, "name" | "url">) =>
  `mailto:?subject=${encodeURIComponent(l.name)}&body=${encodeURIComponent(l.url)}`;
/** The address without its scheme, for reading. */
export const shortUrl = (url: string) => url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
