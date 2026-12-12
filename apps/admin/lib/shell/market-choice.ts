// The person's market (D32, A3b): one choice for the whole admin, remembered in a cookie that names
// whose choice it is, so a second person on the same browser starts from "All markets", not from
// someone else's market. Read on the server, so the first render already shows it. Every staff role
// may choose any market or "All markets" for now (per-person market limits are an open decision).
//
// The cookie is a preference, not a permission: it is read back only through readChoice(), which
// keeps a market only while it is one of the markets the database returns.

export const MARKET_COOKIE = "admin_market";
export const ALL_MARKETS = "all";
/** A year: the choice outlives a session, like the theme. */
export const MARKET_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export type MarketChoice = typeof ALL_MARKETS | string;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CHOICE = /^(all|[A-Z]{2})$/;

/** `<user id>.<choice>`: the choice, and whose it is. */
export function encodeChoice(userId: string, choice: MarketChoice): string {
  if (!UUID.test(userId)) throw new Error("not a user id");
  if (!CHOICE.test(choice)) throw new Error("not a market choice");
  return `${userId.toLowerCase()}.${choice}`;
}

/**
 * The person's market from the cookie's value: theirs, and still a market, else "All markets".
 * `markets` null (they couldn't be read) also means "All markets": a market that can't be checked is
 * never shown as chosen.
 */
export function readChoice(
  value: string | undefined,
  userId: string,
  markets: readonly { code: string }[] | null,
): MarketChoice {
  if (!value || !markets) return ALL_MARKETS;
  const dot = value.lastIndexOf(".");
  if (dot < 0) return ALL_MARKETS;
  const owner = value.slice(0, dot);
  const choice = value.slice(dot + 1);
  if (owner !== userId.toLowerCase() || !CHOICE.test(choice)) return ALL_MARKETS;
  if (choice === ALL_MARKETS) return ALL_MARKETS;
  return markets.some((m) => m.code === choice) ? choice : ALL_MARKETS;
}

/** A submitted choice: "all" or a two-letter code, else null. */
export function parseSubmittedChoice(value: unknown): MarketChoice | null {
  return typeof value === "string" && CHOICE.test(value) ? value : null;
}
