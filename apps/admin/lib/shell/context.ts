import { cookies } from "next/headers";
import { cache } from "react";
import type { StaffMember } from "../auth/decide";
import { requestLogger, serverClient } from "../auth/server";
import { ALL_MARKETS, MARKET_COOKIE, readChoice } from "./market-choice";
import { readMarkets } from "./markets";
import { readableAreas } from "./nav";

// What the shell and the page inside it both need, asked of the database once a request: the areas the
// person may open, and the markets. A page uses them to show only links the person can follow, and to
// filter by the market in the top bar.

export const shellAreas = cache(async (staff: StaffMember) =>
  readableAreas(await serverClient(), staff, await requestLogger()),
);

export const shellMarkets = cache(async () =>
  readMarkets(await serverClient(), await requestLogger()),
);

/** The market chosen in the top bar; null for "All markets". */
export async function chosenMarket(userId: string): Promise<string | null> {
  const cookie = (await cookies()).get(MARKET_COOKIE)?.value;
  const choice = readChoice(cookie, userId, await shellMarkets());
  return choice === ALL_MARKETS ? null : choice;
}
