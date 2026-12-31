import type { SiteState } from "./query";

// What today's server does with a website, from the names on its lists. Apart from model.ts, because the browser
// uses it too and must not fetch what the reads need.

/** A listed website covers its own subdomains, as today's server decides it (embedAllowlist.covers). */
export const covers = (listed: string, host: string) =>
  host === listed || host.endsWith(`.${listed}`);

export function stateOf(
  host: string,
  lists: Record<"ours" | "allowed" | "blocked", readonly string[]>,
): SiteState {
  const on = (list: readonly string[]) => list.some((listed) => covers(listed, host));
  // Blocked wins over allowed there, so it does here.
  if (on(lists.blocked)) return "blocked";
  if (on(lists.ours)) return "ours";
  return on(lists.allowed) ? "allowed" : "new";
}
