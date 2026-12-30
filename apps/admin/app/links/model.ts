// The links we hand out (public.staff_links), as the page shows them. Pure.

export const GROUPS = ["send", "demos", "products", "team"] as const;
export type Group = (typeof GROUPS)[number];
/** What somebody who opens the link meets. */
export const ACCESS = ["open", "password", "sign_in"] as const;
export type Access = (typeof ACCESS)[number];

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
  /** The last check: whether it answered, and when. Null: never checked. */
  check: { ok: boolean; at: string } | null;
  /** Null: nothing counts it. */
  visits: { count: number; href: string } | null;
}

export type State = "works" | "unchecked" | "password" | "sign_in" | "failing" | "offline";

export function stateOf(l: Pick<StaffLink, "offline" | "check" | "access">): State {
  if (l.offline) return "offline";
  if (l.check && !l.check.ok) return "failing";
  if (l.access !== "open") return l.access;
  return l.check ? "works" : "unchecked";
}

/** Whether it may go to somebody outside: never one that is down or for the team. */
export const maySend = (l: Pick<StaffLink, "offline" | "check" | "access" | "group">) =>
  l.group !== "team" && !["offline", "failing"].includes(stateOf(l));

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
