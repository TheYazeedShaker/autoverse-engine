import "server-only";
import { z } from "zod";
import { brochureSite } from "../../../lib/brochures/open-list";
import type { LiveConfig } from "../../../lib/live/read";
import type { Logger } from "../../../lib/log";
import type { BrochureIds } from "../query";
import { Draft } from "./shape";

// What only the configurator server can do: make a brochure's page. It says how the page would go out now, makes a
// private link to the draft, and publishes what the database was asked for. Each is asked once. Logs have the outcome
// and a code: never a link, a reason or a name.

const READ_MS = 8_000;
/** It makes the page, hands it to the database and asks the brochure site to drop its copy. */
const PUBLISH_MS = 30_000;

type Answer = { ok: true; body: unknown } | { ok: false; code: string };

async function post(
  source: LiveConfig,
  path: string,
  body: unknown,
  timeoutMs: number,
): Promise<Answer> {
  try {
    const response = await fetch(`${source.origin}/api/internal/${path}`, {
      method: "POST",
      headers: { authorization: `Bearer ${source.secret}`, "content-type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });
    const said: unknown = await response.json().catch(() => null);
    if (response.ok) return { ok: true, body: said };
    const error = z.object({ error: z.string().regex(/^[a-z_]{1,40}$/) }).safeParse(said);
    return { ok: false, code: error.success ? error.data.error : `http_${response.status}` };
  } catch {
    return { ok: false, code: "no_answer" };
  }
}

/** off: this server has no such address, isn't connected, or can't reach what is filled in. */
export type DraftAnswer = { kind: "ok"; draft: Draft } | { kind: "none" | "off" | "failed" };

export async function readDraft(
  source: LiveConfig | null,
  ids: BrochureIds,
  log: Logger,
): Promise<DraftAnswer> {
  if (!source) return { kind: "off" };
  const answer = await post(source, "brochure", ids, READ_MS);
  const draft = answer.ok ? Draft.safeParse(answer.body) : null;
  if (draft?.success) return { kind: "ok", draft: draft.data };
  const code = answer.ok ? "shape" : answer.code;
  if (code === "no_brochure") return { kind: "none" };
  const off = ["off", "unauthorised", "http_404", "not_found"].includes(code);
  log(off ? "warn" : "error", "brochure_draft_failed", { reason: code });
  return { kind: off ? "off" : "failed" };
}

/** A new private link to the draft, for 15 minutes; null when there is none to give. */
export async function draftLink(
  source: LiveConfig | null,
  ids: BrochureIds,
  log: Logger,
): Promise<string | null> {
  const answer: Answer = source
    ? await post(source, "brochure/preview", ids, READ_MS)
    : { ok: false, code: "off" };
  const link = answer.ok ? z.object({ url: z.url() }).safeParse(answer.body) : null;
  if (link?.success) {
    const url = new URL(link.data.url);
    // A test's own site has no certificate.
    if (url.protocol === "https:" || url.origin === brochureSite()) return url.href;
  }
  log("warn", "brochure_draft_link_failed", { reason: answer.ok ? "shape" : answer.code });
  return null;
}

const Said = z.object({
  outcome: z.enum(["published", "refused", "unknown"]),
  code: z.string().nullable(),
  reasons: z.array(z.string()),
});

/** not_started: it never took the request, so nothing was published. unknown: nobody can say. */
export type Publishing =
  | { outcome: "published" | "not_started" | "unknown" }
  | { outcome: "refused"; code: string; reasons: string[] };

const NOT_TAKEN = new Set([
  "off",
  "unauthorised",
  "bad_request",
  "busy",
  "not_found",
  "http_404",
  "not_claimed",
  "cant_claim",
]);

export async function publishAsked(
  source: LiveConfig,
  requestId: string,
  log: Logger,
): Promise<Publishing> {
  const answer = await post(source, "brochure/publish", { request_id: requestId }, PUBLISH_MS);
  const said = answer.ok ? Said.safeParse(answer.body).data : undefined;
  const result: Publishing =
    said?.outcome === "refused"
      ? { outcome: "refused", code: said.code ?? "", reasons: said.reasons }
      : said
        ? { outcome: said.outcome }
        : { outcome: !answer.ok && NOT_TAKEN.has(answer.code) ? "not_started" : "unknown" };
  log(result.outcome === "published" ? "info" : "error", "brochure_publish", {
    outcome: result.outcome,
    code: said?.code ?? (answer.ok ? null : answer.code),
  });
  return result;
}
