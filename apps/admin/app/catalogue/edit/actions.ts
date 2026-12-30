"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "../../../lib/action-result";
import { callAdminMutate, type MutateResult } from "../../../lib/admin-mutate";
import { serverClient } from "../../../lib/auth/server";
import { evaluateStaff } from "../../../lib/auth/staff";
import { FLAGS } from "../../../lib/flags";
import { liveConfig, type LiveConfig } from "../../../lib/live/read";
import { runPageAction, type PageAction, type Send } from "../../../lib/page-action";
import { STAFF_ROUTES } from "../../../lib/routes";
import { SettingsRequest } from "./contract";
import { editFailure as words } from "./copy";
import { fetchSettings, sendSettings, type LiveSettings } from "./live";
import { apply, changed, problems, same, type Sections } from "./rules";
import { readVersions } from "./versions";

// Every change to a car's Setup and Interactions. In this order: the switch, the person and the request
// (lib/page-action.ts); the live file, which must still be the one the person was looking at; what they
// changed, put into it and checked; a version kept in the database, with the person's own sign-in; then the
// configurator server, which checks again and writes its own file; then the version is marked live.
//
// Whatever stops it after the version is kept leaves it there, not live, and the page offers to try again.
// Nothing is ever sent twice by itself.

const PAGE: PageAction = {
  flag: FLAGS.adminSetupEdit,
  guard: (supabase, log) => evaluateStaff(supabase, "catalogue", "w", log),
  path: STAFF_ROUTES.catalogue.path,
  words,
  onRefused: (log, reason) => log("warn", "car_settings_refused", { reason }),
};

const refused = (message: string): ActionResult => ({ kind: "refused", message });
const UNCONFIRMED: ActionResult = { kind: "unconfirmed", message: words.unconfirmed };

export async function changeSettings(input: unknown): Promise<ActionResult> {
  const result = await runPageAction(PAGE, SettingsRequest, input, change);
  // Also after a refusal: the page then shows what is there.
  revalidatePath(PAGE.path);
  return result;
}

async function change(sent: Send<SettingsRequest>): Promise<ActionResult> {
  const { request, log } = sent;
  const car = { brandKey: request.brandKey, modelKey: request.modelKey };
  const source = liveConfig();
  const read = source && (await fetchSettings(source, car));
  if (!source || read?.kind !== "ok") return refused(words.cantRead);
  const { live } = read;
  if (live.onNewAdmin === false) return refused(words.notOurs);
  if (live.onNewAdmin === null) return refused(words.cantRead);
  if (live.fingerprint !== request.fingerprint) return refused(words.changed);

  let sections: Sections;
  if (request.action === "save") {
    const wrong = problems(live.sections, request.edits, live.choices);
    if (Object.keys(wrong).length > 0) return refused(words.invalid);
    sections = apply(live.sections, request.edits);
  } else {
    const kept = await readVersions(await serverClient(), car, request.version, log);
    if (!kept?.sections) return refused(words.cantRead);
    sections = kept.sections;
    if (request.action === "try_again") {
      // Only the newest can still go live: an older one is put back, as a new version.
      if (kept.versions[0]?.version !== request.version) return refused(words.changed);
      // The file is one we know, so this replaces nothing unseen. If somebody changed it elsewhere since, it is
      // kept below as a new version instead, with what they made of it before it.
      if (
        same(live.sections, sections) ||
        kept.versions.some((v) => v.live_fingerprint === live.fingerprint)
      )
        return goLive(sent, source, live, sections, request.version);
    }
  }
  if (same(live.sections, sections)) return refused(words.noChange);

  const kept = await mutate(sent, "save_car_settings", {
    expected_version: request.seen,
    based_on: live.fingerprint,
    sections,
    live_sections: live.sections,
  });
  if (kept.kind !== "done") return notKept(kept);
  const version = (kept.data as { version?: unknown } | null)?.version;
  if (typeof version !== "number") return UNCONFIRMED;
  return goLive(sent, source, live, sections, version);
}

const mutate = (
  { config, token, request, log }: Send<SettingsRequest>,
  action: "save_car_settings" | "mark_car_settings_live",
  input: Record<string, unknown>,
) =>
  callAdminMutate(
    config,
    token,
    action,
    { brand_key: request.brandKey, model_key: request.modelKey, ...input },
    log,
  );

function notKept(answer: Exclude<MutateResult, { kind: "done" }>): ActionResult {
  switch (answer.kind) {
    case "refused":
      return answer;
    case "not_ready":
      return refused(words.notReady);
    case "signed_out":
      return refused(words.signInAgain);
    case "not_allowed":
      return refused(words.notAllowed);
    case "unconfirmed":
      return UNCONFIRMED;
  }
}

/** Sends a kept version to the configurator server and marks it live once it is. */
async function goLive(
  sent: Send<SettingsRequest>,
  source: LiveConfig,
  live: LiveSettings,
  sections: Sections,
  version: number,
): Promise<ActionResult> {
  const { request, log } = sent;
  const car = { brandKey: request.brandKey, modelKey: request.modelKey };
  const told = (result: string, level: "info" | "warn" | "error" = "warn") =>
    log(level, "car_settings_sent", { result });
  let fingerprint = live.fingerprint;
  // It can be live already: only the mark was lost.
  if (!same(live.sections, sections)) {
    const answer = await sendSettings(source, car, {
      fingerprint: live.fingerprint,
      sections: changed(live.sections, sections),
      by: null,
    });
    if (answer.kind === "refused") {
      told(answer.code);
      return refused(refusalWords(answer.code, answer.reasons));
    }
    if (answer.kind === "lost") {
      // No answer isn't a no: the file itself says.
      const now = await fetchSettings(source, car);
      if (now.kind !== "ok") return (told("lost", "error"), UNCONFIRMED);
      if (!same(now.live.sections, sections)) return (told("lost", "error"), UNCONFIRMED);
      fingerprint = now.live.fingerprint;
    } else fingerprint = answer.fingerprint;
  }
  told("live", "info");
  // If this fails the page still finds it live, because the live settings are this version's.
  await mutate(sent, "mark_car_settings_live", { version, fingerprint });
  return { kind: "done" };
}

function refusalWords(code: string, reasons: readonly string[]): string {
  const because = reasons.length > 0 ? ` ${reasons.join(" ")}` : "";
  switch (code) {
    case "changed":
      return words.changed;
    case "not_moved":
      return words.notOurs;
    case "plan":
      return `${words.plan}${because}`;
    case "invalid":
      return `${words.refused}${because}`;
    default:
      return words.notSaved;
  }
}
