import "server-only";
import { cache } from "react";
import { z } from "zod";
import { configuratorOrigin } from "../../app/catalogue/configurator";
import type { Logger } from "../log";

// What only today's configurator server knows, asked of it as it is now: the websites it allows, blocks
// and turns away, and whether each car's pictures are protected (its docs/new-admin.md). Nothing is
// stored here, so there is no copy to go stale. Asked on the server only, after the page's own guard,
// with a secret from the settings; one deadline, no retry. It never answers with a key, a name or a note.
//
// A failure is said to be a failure: an empty list is never shown for one.

export interface LiveConfig {
  origin: string;
  secret: string;
}

/** Null until both settings are there. ADMIN_SERVER_HOST is only for the tests' own machine. */
export function liveConfig(env: NodeJS.ProcessEnv = process.env): LiveConfig | null {
  const secret = env.ADMIN_SERVER_SECRET?.trim() ?? "";
  const local = /^http:\/\/127\.0\.0\.1:\d+$/.test(env.ADMIN_SERVER_HOST ?? "");
  const origin = local ? env.ADMIN_SERVER_HOST : configuratorOrigin(env.ADMIN_CONFIGURATOR_URL);
  return secret.length >= 24 && origin ? { origin, secret } : null;
}

const TIMEOUT_MS = 6_000;
const PATH = "/api/internal/distribution-and-protection";

const count = z.number().int().nonnegative();
const moment = z.string().refine((at) => !Number.isNaN(Date.parse(at)));
const carKeys = z.object({ brand: z.string(), model: z.string() });

const Sites = z.object({
  enforced: z.boolean(),
  ours: z.array(z.string()),
  allowed: z.array(z.object({ host: z.string(), since: moment.nullable() })),
  blocked: z.array(z.string()),
  attempts: z.array(
    z.object({
      /** null: every website the browser wouldn't name, together. */
      host: z.string().nullable(),
      count,
      firstAt: moment.nullable(),
      lastAt: moment.nullable(),
      lastCar: carKeys.nullable(),
    }),
  ),
});
export type LiveSites = z.output<typeof Sites>;

export const REASONS = [
  "off",
  "waiting",
  "being_made",
  "not_made",
  "unfinished",
  "failed",
  "server_not_set_up",
] as const;

const Protection = z.object({
  known: z.boolean(),
  keyDates: z.boolean(),
  cars: z.array(
    carKeys.extend({
      protected: z.boolean(),
      reason: z.enum(REASONS).nullable(),
      needsRetry: z.boolean(),
      keyVersion: count.nullable(),
      keyMadeAt: moment.nullable(),
      picturesAt: moment.nullable(),
    }),
  ),
});
export type LiveProtection = z.output<typeof Protection>;
export type ProtectedCar = LiveProtection["cars"][number];

const PARTS = { sites: Sites, protection: Protection };
type Part = keyof typeof PARTS;
export type Live<T> = { kind: "ok"; data: T } | { kind: "not_connected" | "failed" };

async function ask<P extends Part>(
  part: P,
  log: Logger,
  config: LiveConfig | null = liveConfig(),
): Promise<Live<z.output<(typeof PARTS)[P]>>> {
  if (!config) {
    log("warn", "live_facts_not_connected", { part });
    return { kind: "not_connected" };
  }
  const failed = (reason: string) => {
    log("error", "live_facts_failed", { part, reason });
    return { kind: "failed" } as const;
  };
  try {
    const response = await fetch(`${config.origin}${PATH}?part=${part}`, {
      headers: { authorization: `Bearer ${config.secret}` },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return failed(`http_${response.status}`);
    const answer = z
      .object({ version: z.literal(1), [part]: PARTS[part] })
      .safeParse(await response.json());
    if (!answer.success) return failed("shape");
    log("info", "live_facts_read", { part });
    return { kind: "ok", data: answer.data[part] as z.output<(typeof PARTS)[P]> };
  } catch (err) {
    return failed(err instanceof Error ? err.name : "unknown");
  }
}

/** Asked once for each request, however many parts of the page look at the answer. */
export const readLive = cache(ask) as typeof ask;
