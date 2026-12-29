import "server-only";
import { unstable_cache } from "next/cache";
import type { Logger } from "../../../lib/log";
import { logWebFailure, readWebRows, webConfig, WebReadError, type WebRows } from "./posthog";
import type { Window } from "./window";

// One set of answers per period, shared by everyone for ten minutes, so page loads and Refresh don't
// multiply the queries. The ten minutes are part of the key: an answer is never older than that, where
// revalidation alone would hand the first visitor of the day yesterday's. After a failure PostHog is left
// alone for a minute (or as long as it asks), and the page says so meanwhile. Only counts are kept.

const KEEP_SECONDS = 600;
const PAUSE_SECONDS = 60;
const LONGEST_PAUSE_SECONDS = 3600;

export interface WebAnswer {
  rows: WebRows;
  /** When PostHog was asked. */
  readAt: string;
}

const read = unstable_cache(
  async (before: string, from: string, until: string, slot: number): Promise<WebAnswer> => {
    const config = webConfig();
    if (!config) throw new WebReadError("settings", "missing");
    const rows = await readWebRows(config, { before, from, until });
    return {
      rows,
      readAt: new Date(Math.max(Date.now(), slot * KEEP_SECONDS * 1000)).toISOString(),
    };
  },
  ["admin-page-visits-1"],
  { revalidate: KEEP_SECONDS },
);

const running = new Map<string, Promise<WebAnswer>>();
let pausedUntil = 0;

export async function readWebVisits(
  window: Window,
  log: Logger,
): Promise<WebAnswer | "not_connected" | null> {
  if (!webConfig()) return "not_connected";
  if (Date.now() < pausedUntil) return null;
  const slot = Math.floor(Date.now() / (KEEP_SECONDS * 1000));
  const key = [window.before, window.from, window.until, slot].join(" ");
  let answer = running.get(key);
  if (!answer) {
    answer = read(window.before, window.from, window.until, slot);
    running.set(key, answer);
  }
  try {
    return await answer;
  } catch (err) {
    logWebFailure(log, err);
    const asked = err instanceof WebReadError ? err.retryAfter : null;
    const pause = Math.min(LONGEST_PAUSE_SECONDS, Math.max(PAUSE_SECONDS, asked ?? 0));
    pausedUntil = Date.now() + pause * 1000;
    return null;
  } finally {
    running.delete(key);
  }
}
