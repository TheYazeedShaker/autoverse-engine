import "server-only";
import { z } from "zod";
import type { LiveConfig } from "../../../lib/live/read";
import type { Logger } from "../../../lib/log";
import type { WebsiteRequest } from "./contract";

// Asks today's configurator server to change one website. It is the only one that writes the two lists, so the
// current admin and this one always show the same. Asked once, never again by itself. Its answer is read by its
// code. Neither the website nor the person is logged.

/** It waits up to 20 seconds for GitHub. */
const CHANGE_MS = 25_000;

const Done = z.object({ ok: z.literal(true), changed: z.boolean() });
const Refused = z.object({ error: z.string().regex(/^[a-z_]{1,40}$/) });

export type Changed =
  | { kind: "done" }
  /** It answered no: nothing was changed. */
  | { kind: "refused"; code: string }
  /** Nobody can say. */
  | { kind: "unknown" };

export async function sendWebsite(
  source: LiveConfig,
  request: WebsiteRequest,
  by: string,
  log: Logger,
): Promise<Changed> {
  const changed = await ask(source, { ...request, by });
  log(changed.kind === "done" ? "info" : "warn", "website_change", {
    change: request.change,
    outcome: changed.kind === "refused" ? changed.code : changed.kind,
  });
  return changed;
}

async function ask(source: LiveConfig, body: unknown): Promise<Changed> {
  try {
    const response = await fetch(`${source.origin}/api/internal/site-lists`, {
      method: "POST",
      headers: { authorization: `Bearer ${source.secret}`, "content-type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(CHANGE_MS),
    });
    // It answers no change with 404: the address isn't there yet.
    if (response.status === 404) return { kind: "refused", code: "off" };
    const said: unknown = await response.json();
    if (response.ok) return Done.safeParse(said).success ? { kind: "done" } : { kind: "unknown" };
    const refused = Refused.safeParse(said);
    // "failed" is its own "I don't know".
    return refused.success && refused.data.error !== "failed"
      ? { kind: "refused", code: refused.data.error }
      : { kind: "unknown" };
  } catch {
    return { kind: "unknown" };
  }
}
