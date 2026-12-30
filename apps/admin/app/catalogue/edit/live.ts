import "server-only";
import { cache } from "react";
import { z } from "zod";
import { requestLogger } from "../../../lib/auth/server";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../../lib/flags";
import { liveConfig, type LiveConfig } from "../../../lib/live/read";
import type { Choices, Sections } from "./rules";

// A car's settings as its live file has them, read from and saved to the configurator server (its
// docs/new-admin.md), which stays the only one that writes the file. Asked on the server only, with the
// secret the two share. Reading has one deadline and no retry. A save is sent once: when no answer comes,
// nobody here guesses (send.ts reads the file again and compares).

const READ_MS = 6_000;
/** The server waits up to 20 seconds for its own copy to be kept. */
const SAVE_MS = 30_000;

const tree = z.record(z.string(), z.json()).nullable();
const list = z.array(z.json()).nullable();
const choice = z.object({ id: z.string(), label: z.string() });
const Live = z.object({
  onNewAdmin: z.boolean().nullable(),
  fingerprint: z.string().min(8),
  sections: z.object({
    ui: tree,
    defaults: tree,
    lightings: list,
    defaults_lighting: z.string().nullable(),
    dayNight: tree,
    interactionBase: tree,
    interactions: list,
  }),
  choices: z.object({
    trims: z.array(choice.extend({ colours: z.array(z.string()), interiors: z.array(z.string()) })),
    colours: z.array(choice),
    interiors: z.array(choice),
    fonts: z.array(z.string()),
    icons: z.array(z.string()),
  }),
  films: z.array(z.string()).nullable().optional(),
});

export interface LiveSettings {
  /** null: which admin changes it couldn't be told. */
  onNewAdmin: boolean | null;
  fingerprint: string;
  sections: Sections;
  choices: Choices;
}
export interface CarKeys {
  brandKey: string;
  modelKey: string;
}
/** off: the way in isn't switched on there, or isn't there yet. */
export type LiveAnswer = { kind: "ok"; live: LiveSettings } | { kind: "off" | "no_car" | "failed" };

const Refusal = z.object({ error: z.string(), reasons: z.array(z.string()).optional() });

const post = (source: LiveConfig, path: string, body: unknown, ms: number) =>
  fetch(`${source.origin}/api/internal/${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${source.secret}`, "content-type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(ms),
  });

export async function fetchSettings(
  source: LiveConfig,
  { brandKey, modelKey }: CarKeys,
): Promise<LiveAnswer & { reason?: string }> {
  try {
    const response = await post(
      source,
      "car-settings",
      { brand: brandKey, model: modelKey },
      READ_MS,
    );
    const body: unknown = await response.json().catch(() => null);
    if (response.ok) {
      const read = Live.safeParse(body);
      if (!read.success) return { kind: "failed", reason: "unexpected_answer" };
      const { films, choices, ...live } = read.data;
      return { kind: "ok", live: { ...live, choices: { ...choices, films: films ?? null } } };
    }
    const code = Refusal.safeParse(body).data?.error ?? null;
    const reason = `http_${response.status}`;
    if (code === "no_car") return { kind: "no_car", reason };
    // Its own "off", another secret, or a server that doesn't have the address yet.
    if (code === "off" || response.status === 401 || response.status === 404)
      return { kind: "off", reason };
    return { kind: "failed", reason };
  } catch (err) {
    return { kind: "failed", reason: err instanceof Error ? err.name : "unknown" };
  }
}

export type SaveAnswer =
  | { kind: "ok"; fingerprint: string }
  | { kind: "refused"; code: string; reasons: string[] }
  /** Nobody knows. */
  | { kind: "lost" };

const Saved = z.object({ ok: z.literal(true), fingerprint: z.string().min(8) });

export async function sendSettings(
  source: LiveConfig,
  { brandKey, modelKey }: CarKeys,
  save: { fingerprint: string; sections: Partial<Sections>; by: string | null },
): Promise<SaveAnswer> {
  try {
    const { by, ...rest } = save;
    const response = await post(
      source,
      "car-settings/save",
      { brand: brandKey, model: modelKey, ...rest, ...(by ? { by } : {}) },
      SAVE_MS,
    );
    const body: unknown = await response.json().catch(() => null);
    if (response.ok) {
      const saved = Saved.safeParse(body);
      return saved.success ? { kind: "ok", fingerprint: saved.data.fingerprint } : { kind: "lost" };
    }
    const refused = Refusal.safeParse(body);
    // "failed" is the server's own "I don't know": look before trying again.
    return refused.success && refused.data.error !== "failed"
      ? { kind: "refused", code: refused.data.error, reasons: refused.data.reasons ?? [] }
      : { kind: "lost" };
  } catch {
    return { kind: "lost" };
  }
}

/**
 * One car's live settings, asked once while a page renders. Off with its switch: then nothing is asked, and
 * every page is as it was.
 */
export const readLiveSettings = cache(
  async (brandKey: string, modelKey: string): Promise<LiveAnswer> => {
    if (!brandKey || !modelKey) return { kind: "no_car" };
    if (!(await isFlagEnabled(FLAGS.adminSetupEdit, ADMIN_DISTINCT_ID))) return { kind: "off" };
    const source = liveConfig();
    if (!source) return { kind: "off" };
    const started = Date.now();
    const { reason, ...answer } = await fetchSettings(source, { brandKey, modelKey });
    (await requestLogger())(answer.kind === "failed" ? "warn" : "info", "car_settings_read", {
      result: answer.kind,
      ...(reason ? { reason } : {}),
      ms: Date.now() - started,
    });
    return answer;
  },
);
