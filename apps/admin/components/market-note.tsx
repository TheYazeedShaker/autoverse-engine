import { cookies } from "next/headers";
import type { ReactNode } from "react";
import type { StaffMember } from "../lib/auth/decide";
import { requestLogger, serverClient } from "../lib/auth/server";
import { ALL_MARKETS, MARKET_COOKIE, readChoice } from "../lib/shell/market-choice";
import { readMarkets } from "../lib/shell/markets";

/** One line for a page that can't be split by market, shown only when the top bar has one chosen. */
export async function MarketNote({ staff, children }: { staff: StaffMember; children: ReactNode }) {
  const markets = await readMarkets(await serverClient(), await requestLogger());
  const choice = readChoice((await cookies()).get(MARKET_COOKIE)?.value, staff.userId, markets);
  if (choice === ALL_MARKETS) return null;
  return <p className="text-admin-ink-muted text-dense">{children}</p>;
}
