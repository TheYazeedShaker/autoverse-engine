// The older requests' read and three actions, against the contract fake with the real admin-mutate handler in
// front: who may do what, what a reader isn't given, somebody else first, and both switches.
import { afterAll, beforeAll, beforeEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import {
  LEGACY_LEAD_STATUSES,
  type LegacyLead,
} from "../../../../../packages/engine-core/src/database.daily-work.types";
import { ROLE_ORDER, staffEmail } from "../../../e2e/fake-stack/fixtures.mjs";
import { legacyLeads } from "../../../e2e/fake-stack/legacy-leads.mjs";
import { createFakeStack, type FakeStack } from "../../../e2e/fake-stack/server.mjs";
import * as session from "../../../e2e/fake-stack/session";
import { OLDER_STATUSES } from "../lead-words";
import { failureCopy } from "./copy";
import { readOlderLead, type OlderDetailRow } from "./inbox-read";

const next = vi.hoisted(() => ({ jar: new Map<string, string>(), revalidated: [] as string[] }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: (path: string) => void next.revalidated.push(path),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...next.jar].map(([name, value]) => ({ name, value })),
    get: (name: string) => (next.jar.has(name) ? { name, value: next.jar.get(name) } : undefined),
    set: (name: string, value: string) => void next.jar.set(name, value),
    delete: (name: string) => void next.jar.delete(name),
  }),
  headers: async () => new Headers({ host: "admin.example.test" }),
}));
const { addOlderNote, revealOlderContact, setOlderStatus } = await import("./actions");

// The one with something more in it: "contacted", with an email.
const LEAD = legacyLeads()[1]!;
const ID = String(LEAD.id);
const saved = { ...process.env };
let stack: FakeStack;
let url: string;
let logged: string[];

beforeAll(async () => {
  stack = createFakeStack();
  url = await stack.listen(0);
  Object.assign(process.env, {
    SUPABASE_URL: url,
    SUPABASE_ANON_KEY: session.ANON_KEY,
    NEXT_PUBLIC_POSTHOG_KEY: "phc_fixture",
    NEXT_PUBLIC_POSTHOG_HOST: url,
  });
});
afterAll(async () => {
  process.env = saved;
  await stack.close();
});
beforeEach(async () => {
  await session.control(url, "reset");
  await session.control(url, "leads-flag", { enabled: true });
  await session.control(url, "older-lead", { enabled: true });
  next.jar = new Map();
  next.revalidated.length = 0;
  logged = [];
  for (const level of ["log", "warn", "error"] as const)
    vi.spyOn(console, level).mockImplementation(
      (...line: unknown[]) => void logged.push(line.join(" ")),
    );
});
const signIn = async (role: string) => {
  next.jar = await session.signInWithTotp(url, staffEmail(role));
};
const read = () => readOlderLead(session.sessionClient(url, next.jar), LEAD.id, vi.fn());

it("has engine-core's shape and statuses", () => {
  expectTypeOf<OlderDetailRow>().toEqualTypeOf<LegacyLead>();
  expect(OLDER_STATUSES).toEqual(LEGACY_LEAD_STATUSES);
});

describe("who may", () => {
  it.each(ROLE_ORDER)("%s", async (role) => {
    await signIn(role);
    const works = ["superadmin", "ops"].includes(role);
    const reads = works || ["sales", "marketing"].includes(role);
    const answer = await read();
    expect(answer.kind).toBe(reads ? "ok" : "refused");
    if (answer.kind === "ok") {
      expect(JSON.stringify(answer.data)).not.toContain(LEAD.phone);
      expect([answer.data.answers, answer.data.answers_withheld]).toEqual(
        works ? [LEAD.notes, false] : [null, true],
      );
    }
    const results = [
      await revealOlderContact(ID, "phone"),
      await setOlderStatus("contacted", ID, "closed"),
      await addOlderNote(ID, "Private note"),
    ];
    expect(results.map((r) => r.ok)).toEqual([reads, works, works]);
    for (const r of results)
      if (!r.ok) expect(r).toEqual({ ok: false, reason: failureCopy.notAllowed });
    expect(stack.state.audit.map((r) => r.action)).toEqual(reads ? ["lead.reveal_phone"] : []);
    // Nothing of a person in either log.
    expect(JSON.stringify([logged, stack.state.functionLog])).not.toMatch(
      /999 ?100|Private|@example/,
    );
  });

  it("nobody while either switch is off", async () => {
    await signIn("superadmin");
    await session.control(url, "older-lead", { enabled: false });
    expect(await addOlderNote(ID, "A note")).toEqual({ ok: false, reason: failureCopy.olderOff });
    await session.control(url, "older-lead", { enabled: true });
    await session.control(url, "leads-flag", { enabled: false });
    expect(await revealOlderContact(ID, "phone")).toEqual({
      ok: false,
      reason: failureCopy.pageOff,
    });
    expect(stack.state.functionLog).toEqual([]);
  });
});

it("somebody else first: nothing is saved, and the page reads again", async () => {
  await signIn("ops");
  await session.control(url, "older-lead", { change: { id: LEAD.id, status: "booked" } });
  expect(await setOlderStatus("contacted", ID, "closed")).toEqual({
    ok: false,
    reason: "Somebody else changed this first: look at it again.",
  });
  expect(next.revalidated).toEqual(["/leads"]);
  expect(await read()).toMatchObject({ data: { status: "scheduled" } });
});

it("a request that isn't valid never leaves the admin", async () => {
  await signIn("ops");
  for (const r of [
    await revealOlderContact(ID, "full_name"),
    await revealOlderContact("x", "phone"),
    await setOlderStatus("contacted", ID, "won"),
    await setOlderStatus("won", ID, "closed"),
    await addOlderNote(ID, " "),
  ])
    expect(r).toEqual({ ok: false, reason: failureCopy.invalid });
  expect(stack.state.functionLog).toEqual([]);
});
