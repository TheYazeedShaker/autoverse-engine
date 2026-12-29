import { cache } from "react";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { parseAnalyticsQuery } from "./query";
import { readTotals } from "./read";

/** What each configurator did in the last 30 days, read once for each request. */
export const requestUsage = cache(async () => {
  const { from, to } = parseAnalyticsQuery({}, new Date());
  return readTotals(await serverClient(), await requestLogger(), "usage_30_days", from, to);
});
