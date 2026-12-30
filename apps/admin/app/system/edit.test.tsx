// @vitest-environment node
// The System page's changes: server actions anyone can send a POST to, against the contract fake with
// admin-mutate's own handler behind it, and what each role's page offers.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ALERT_KINDS } from "../../../../packages/engine-core/src/database.alert-emails.types";
import { ROLE_ORDER, staffEmail } from "../../e2e/fake-stack/fixtures.mjs";
import { createFakeStack, type FakeStack } from "../../e2e/fake-stack/server.mjs";
import * as session from "../../e2e/fake-stack/session";
import { serverClient } from "../../lib/auth/server";
import type { SystemRequest } from "./contract";
import { systemCopy } from "./copy";
import { COUNTRY_CODES } from "./countries";
import { systemFailure as words } from "./edit-copy";
import { readPutAway, readSystem } from "./read";

const next = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  flags: new Set<string>(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: (f: unknown) => f }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...next.jar].map(([name, value]) => ({ name, value })),
    get: (name: string) => (next.jar.has(name) ? { name, value: next.jar.get(name) } : undefined),
    set: (name: string, value: string) => void next.jar.set(name, value),
    delete: (name: string) => void next.jar.delete(name),
  }),
  headers: async () => new Headers({ host: "admin.example.test" }),
}));
vi.mock("../../lib/flags", async (original) => ({
  ...(await original<typeof import("../../lib/flags")>()),
  isFlagEnabled: async (flag: string) => next.flags.has(flag),
}));
const { changeSystem } = await import("./actions");

let stack: FakeStack;
let url: string;
let logged: string[] = [];
const saved = { ...process.env };
beforeAll(async () => {
  stack = createFakeStack();
  url = await stack.listen(0);
  Object.assign(process.env, { SUPABASE_URL: url, SUPABASE_ANON_KEY: "sb_publishable_fixture" });
});
afterAll(async () => {
  process.env = saved;
  await stack.close();
});
beforeEach(async () => {
  await session.control(url, "reset");
  next.jar = new Map();
  next.flags = new Set(["admin_system", "admin_system_edit"]);
  logged = [];
  for (const level of ["log", "warn", "error"] as const)
    vi.spyOn(console, level).mockImplementation((...l: unknown[]) => void logged.push(l.join(" ")));
});
const signIn = async (role: string) => {
  next.jar = await session.signInWithTotp(url, staffEmail(role));
};
const read = async () => {
  const answer = await readSystem(await serverClient(), () => {});
  const { emails, open, nGen } = answer;
  if (!emails || !open || !nGen || emails === "missing" || open === "missing" || nGen === "missing")
    throw new Error("a read failed");
  return { emails, open, nGen: nGen.data! };
};

const ON_CALL = "on-call@studio.example.test";
const SEEN = { on: true, kinds: ["pictures_down", "pictures_up"] };
const done = { kind: "done" };
const refused = (message: string) => ({ kind: "refused", message });

/** One good request of each kind, against the fixtures. */
async function requests(): Promise<Record<string, SystemRequest>> {
  const { emails, nGen } = await (async () => {
    const jar = next.jar;
    await signIn("superadmin");
    const all = await read();
    next.jar = jar;
    return all;
  })();
  const { at, flag, country } = nGen.questions[0]!;
  return {
    save: {
      action: "save_alert_recipient",
      input: { address: ON_CALL, on: false, kinds: null, expected: SEEN },
    },
    remove: {
      action: "remove_alert_recipient",
      input: { address: ON_CALL, expected: { on: false, kinds: null } },
    },
    kind: { action: "set_alert_kind", input: { kind: "tokens_out", on: false, expected_on: true } },
    pause: {
      action: "pause_alert_emails",
      input: { paused: false, until: null, expected_paused: true, expected_until: emails.until },
    },
    solve: { action: "solve_problem", input: { id: 3 } },
    away: { action: "put_away_problems", input: { ids: [2] } },
    back: { action: "bring_back_problems", input: { ids: [2] } },
    fine: { action: "mark_ngen_sign_in_fine", input: { at, flag, country } },
    signOut: { action: "sign_out_ngen_person", input: { at, country: country! } },
    countries: {
      action: "set_ngen_countries",
      input: { organisation_id: nGen.clients[1]!.id, countries: ["QA"], expected: [] },
    },
  };
}
/** Each request to admin-mutate has its own. */
const TRACE = /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/;
const OWNERS = ["save", "remove", "solve", "away", "back"];

describe("who may change what", () => {
  it.each(ROLE_ORDER)("%s", async (role) => {
    const all = await requests();
    await signIn(role);
    for (const [name, request] of Object.entries(all)) {
      const may =
        role === "superadmin" || (["ops", "tech"].includes(role) && !OWNERS.includes(name));
      expect(await changeSystem(request), `${role}, ${name}`).toEqual(
        may ? done : refused(words.notAllowed),
      );
    }
    // A refusal never left the admin.
    const sent = new Set(stack.state.functionLog.map((l) => JSON.stringify(l).match(TRACE)?.[0]));
    expect(sent.size).toBe(role === "superadmin" ? 10 : ["ops", "tech"].includes(role) ? 5 : 0);
  });

  it("nobody while the page or its forms are off, or signed out", async () => {
    const { kind } = await requests();
    await signIn("superadmin");
    for (const off of ["admin_system", "admin_system_edit"]) {
      next.flags = new Set(["admin_system", "admin_system_edit"].filter((f) => f !== off));
      expect(await changeSystem(kind), off).toEqual(refused(words.pageOff));
    }
    next.flags = new Set(["admin_system", "admin_system_edit"]);
    next.jar = new Map();
    await expect(changeSystem(kind)).rejects.toMatchObject({
      digest: expect.stringContaining("/sign-in"),
    });
    expect(stack.state.functionLog).toEqual([]);
  });
});

describe("a change", () => {
  beforeEach(() => signIn("superadmin"));

  it("is there when the page is read again", async () => {
    const all = await requests();
    for (const name of ["save", "kind", "pause", "solve", "away", "fine", "countries"])
      expect(await changeSystem(all[name]), name).toEqual(done);
    const { emails, open, nGen } = await read();
    expect(emails.recipients.find((r) => r.address === ON_CALL)).toMatchObject({
      on: false,
      kinds: null,
    });
    expect(emails).toMatchObject({ paused: false, until: null, kinds: { tokens_out: false } });
    expect(open.map((p) => p.id)).toEqual([4]);
    expect(nGen.questions.map((q) => q.flag)).toEqual(["many_refused"]);
    expect(nGen.clients[1]!.countries).toEqual(["QA"]);
    const away = await readPutAway(await serverClient(), () => {});
    expect(Array.isArray(away) && away.map((p) => p.id)).toEqual([2]);
  });

  it("never goes over somebody else's", async () => {
    const { pause } = await requests();
    await session.control(url, "system", { touch: true });
    expect(await changeSystem(pause)).toEqual({
      kind: "refused",
      message: expect.stringMatching(/somebody else changed this first/i),
    });
  });

  it("that isn't valid never leaves the admin, and no address is logged", async () => {
    const { save, kind } = await requests();
    for (const bad of [
      null,
      { action: "drop_table", input: {} },
      { action: "sign_out_ngen_person", input: { at: "today", country: "FR" } },
      { ...save, input: { ...save!.input, address: "not an address" } },
      { ...save, input: { ...save!.input, kinds: [] } },
      { ...save, input: { ...save!.input, note: "x" } },
      { ...kind, input: { ...kind!.input, kind: "constructor" } },
      { action: "put_away_problems", input: { ids: [] } },
    ])
      expect(await changeSystem(bad)).toEqual(refused(words.invalid));
    expect(stack.state.functionLog).toEqual([]);
    expect(await changeSystem(save)).toEqual(done);
    expect(JSON.stringify([logged, stack.state.functionLog])).not.toMatch(/on-call|example\.test/);
  });
});

it("names every alert kind the database has, and only countries that are", () => {
  expect(Object.keys(systemCopy.emails.names)).toEqual([...ALERT_KINDS]);
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  expect(new Set(COUNTRY_CODES).size).toBe(245);
  for (const code of COUNTRY_CODES) expect(names.of(code), code).not.toBe(code);
});
