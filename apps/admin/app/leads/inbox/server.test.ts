// The inbox's reads and its four actions, against the contract fake with the real admin-mutate handler
// in front: who may do what, that a read is masked and only a reveal or an export isn't, what is
// recorded, and what the person is told when it didn't work.
import { afterAll, beforeAll, beforeEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import {
  LEADS_MAX_LIMIT,
  type LeadDetail as DbLead,
  type LeadsPage as DbPage,
} from "../../../../../packages/engine-core/src/database.read-rpcs.types";
import {
  LEAD_NOTE_MAX_LENGTH,
  type LeadExport,
} from "../../../../../packages/engine-core/src/database.types";
import { ROLE_ORDER, staffEmail } from "../../../e2e/fake-stack/fixtures.mjs";
import { legacyLeads } from "../../../e2e/fake-stack/legacy-leads.mjs";
import { newLeads } from "../../../e2e/fake-stack/new-leads.mjs";
import { createFakeStack, type FakeStack } from "../../../e2e/fake-stack/server.mjs";
import * as session from "../../../e2e/fake-stack/session";
import { failureCopy, NOTE_MAX_LENGTH } from "./copy";
import type { ExportAnswer } from "./export-file";
import {
  NEW_READ_SIZE,
  readLead,
  readNewLeads,
  type LeadDetailRow,
  type LeadsPage,
} from "./inbox-read";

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

const { addLeadNote, exportLeads, revealLeadContact, setLeadStatus } = await import("./actions");

const [LEAD] = newLeads();
const ID = LEAD!.id;
const ALL = { market: null, type: null, status: null, from: null, to: null };
const NEW_ONLY = { fresh: ALL, older: [] };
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
const client = () => session.sessionClient(url, next.jar);
const acts = () => stack.state.audit.filter((r) => r.action.startsWith("lead."));

/** No stored phone or email in the text, but for the ones named. */
function expectNoContact(text: string) {
  for (const l of newLeads()) {
    expect(text).not.toContain(l.phone);
    if (l.email) expect(text).not.toContain(l.email);
  }
}

describe("the contract with the database's types", () => {
  it("has engine-core's shapes and limits", () => {
    expectTypeOf<LeadsPage>().toEqualTypeOf<DbPage>();
    expectTypeOf<LeadDetailRow>().toEqualTypeOf<DbLead>();
    expectTypeOf<ExportAnswer>().toEqualTypeOf<LeadExport>();
    expect(NOTE_MAX_LENGTH).toBe(LEAD_NOTE_MAX_LENGTH);
    expect(NEW_READ_SIZE).toBe(LEADS_MAX_LIMIT);
  });
});

describe("the reads", () => {
  it.each(ROLE_ORDER)("%s: as the role table says, and masked", async (role) => {
    await signIn(role);
    const log = vi.fn();
    const list = await readNewLeads(client(), ALL, {}, log);
    const lead = await readLead(client(), ID, log);
    const allowed = ["superadmin", "ops", "sales", "marketing"].includes(role);
    expect([list.kind, lead.kind]).toEqual(allowed ? ["ok", "ok"] : ["refused", "refused"]);
    if (list.kind === "ok") expect(list.data.can_work).toBe(["superadmin", "ops"].includes(role));
    if (lead.kind === "ok") expect(lead.data.can_reveal).toBe(true);
    expectNoContact(JSON.stringify([list, lead, log.mock.calls]));
  });

  it("filter by market, and say when the function isn't there, fails or stops masking", async () => {
    await signIn("sales");
    const read = () => readNewLeads(client(), { ...ALL, market: "QX" }, {}, vi.fn());
    const list = await read();
    expect(list.kind === "ok" && new Set(list.data.leads.map((l) => l.market_code))).toEqual(
      new Set(["QX"]),
    );
    for (const [mode, kind] of [
      ["missing", "missing"],
      ["down", "failed"],
      ["unmasked", "failed"],
    ]) {
      await session.control(url, "new-leads", { mode });
      expect(await read(), mode).toEqual({ kind });
    }
    await session.control(url, "new-leads", { mode: "no-reveal" });
    expect(await readLead(client(), ID, vi.fn())).toMatchObject({ data: { can_reveal: false } });
    await session.control(url, "new-leads", { mode: "ok" });
    const none = "00000000-0000-4000-8000-00000000ffff";
    expect(await readLead(client(), none, vi.fn())).toEqual({ kind: "not_found" });
  });
});

describe("who may act", () => {
  const everything = async () => [
    await revealLeadContact(ID, "phone"),
    await exportLeads(NEW_ONLY),
    await setLeadStatus(ID, "won"),
    await addLeadNote(ID, "A note"),
  ];

  it.each(ROLE_ORDER)("%s", async (role) => {
    await signIn(role);
    const works = ["superadmin", "ops"].includes(role);
    const reveals = works || ["sales", "marketing"].includes(role);
    const results = await everything();
    expect(results.map((r) => r.ok)).toEqual([reveals, works, works, works]);
    for (const r of results)
      if (!r.ok) expect(r).toEqual({ ok: false, reason: failureCopy.notAllowed });
    expect(acts().map((r) => r.action)).toEqual([
      ...(reveals ? ["lead.reveal_phone"] : []),
      ...(works ? ["lead.export"] : []),
    ]);
  });

  it("nobody while the page is off", async () => {
    await signIn("superadmin");
    await session.control(url, "leads-flag", { enabled: false });
    for (const r of await everything())
      expect(r).toEqual({ ok: false, reason: failureCopy.pageOff });
    expect(acts()).toEqual([]);
  });

  it("nobody signed out: they are sent to sign in", async () => {
    await expect(revealLeadContact(ID, "phone")).rejects.toMatchObject({
      digest: expect.stringContaining("/sign-in?next=%2Fleads"),
    });
  });
});

describe("reveal and export", () => {
  it("give the value to the caller only, and leave one audit row of the act", async () => {
    await signIn("ops");
    expect(await revealLeadContact(ID, "phone")).toEqual({ ok: true, value: LEAD!.phone });
    const file = await exportLeads({ fresh: { ...ALL, market: "QX" }, older: [] });
    if (!file.ok) throw new Error(file.reason);
    const inQx = newLeads().filter((l) => l.market_code === "QX");
    expect([file.leads, file.people]).toEqual([inQx.length, inQx.length]);
    expect(file.csv.split("\r\n")).toHaveLength(inQx.length + 2);
    // A phone starts with a plus, so it is written as text.
    expect(file.csv).toContain(`"'${LEAD!.phone}"`);
    expect(file.csv).not.toContain("Private words");
    expect(file.fileName).toMatch(/^leads-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(acts().map((r) => r.action)).toEqual(["lead.reveal_phone", "lead.export"]);
    // Neither the admin's log, the function's nor the audit rows hold a contact.
    expectNoContact(JSON.stringify([logged, stack.state.functionLog, stack.state.audit]));
    expect(logged.join()).toContain("admin_mutate_call");
  });

  it("stop at the database's caps, with its own sentence", async () => {
    await signIn("ops");
    for (let i = 0; i < 5; i++) expect((await exportLeads(NEW_ONLY)).ok).toBe(true);
    expect(await exportLeads(NEW_ONLY)).toEqual({
      ok: false,
      reason: "Too many exports: at most 5 in 24 hours. Try again later.",
    });
  });
});

describe("the export of older requests", () => {
  const older = legacyLeads();
  const [FIRST, SECOND] = older;
  const ids = [FIRST!.id, SECOND!.id];
  beforeEach(() => session.control(url, "older-lead", { enabled: true }));
  const lines = (csv: string) => csv.trim().split("\r\n");

  it("is one file with the new leads, the newest first, and says who recorded no consent", async () => {
    await signIn("ops");
    const file = await exportLeads({ fresh: ALL, older: ids });
    if (!file.ok) throw new Error(file.reason);
    const all = newLeads().length;
    expect([file.leads, file.missing]).toEqual([all + 2, null]);
    const [head, ...rows] = lines(file.csv);
    expect(rows).toHaveLength(all + 2);
    expect(head).toContain('"Consent text","Consent recorded","Colour","Their answers"');
    const none = rows.filter((r) => r.includes('"Not recorded (older form)","No"'));
    expect(none).toHaveLength(2);
    expect(none.join()).toContain(FIRST!.phone);
    expect(none.join()).toContain(SECOND!.notes);
    const times = rows.map((r) => r.split('","')[0]!);
    expect(times).toEqual([...times].sort().reverse());
    // Two lists, two rows of the act, and no contact in either or in a log.
    expect(acts().map((r) => [r.action, (r.after as { older?: boolean }).older])).toEqual([
      ["lead.export", true],
      ["lead.export", undefined],
    ]);
    const kept = JSON.stringify([logged, stack.state.functionLog, stack.state.audit]);
    expectNoContact(kept);
    expect(kept).not.toContain(FIRST!.phone);
    expect(kept).not.toContain(FIRST!.name);
  });

  it("alone asks nothing of the new leads", async () => {
    await signIn("superadmin");
    const file = await exportLeads({ fresh: null, older: ids });
    expect(file).toMatchObject({ ok: true, leads: 2, people: 2, missing: null });
    expect(acts()).toHaveLength(1);
  });

  it("with only the last of the day's five left has the older ones, and says what isn't in it", async () => {
    await signIn("ops");
    for (let i = 0; i < 4; i++) expect((await exportLeads(NEW_ONLY)).ok).toBe(true);
    expect(await exportLeads({ fresh: ALL, older: ids })).toMatchObject({
      ok: true,
      leads: 2,
      missing: expect.stringMatching(/^The new leads aren't in the file. Too many exports/),
    });
    expect(await exportLeads({ fresh: ALL, older: ids })).toMatchObject({ ok: false });
    expect(acts()).toHaveLength(5);
  });

  it("isn't for sales, nor while older requests are switched off, nor by anything but numbers", async () => {
    await signIn("sales");
    const ask = { fresh: null, older: ids };
    expect(await exportLeads(ask)).toEqual({ ok: false, reason: failureCopy.notAllowed });
    await signIn("ops");
    for (const bad of [["1"], [1.5], [-1], Array.from({ length: 501 }, (_, i) => i + 1)])
      expect(await exportLeads({ fresh: null, older: bad })).toEqual({
        ok: false,
        reason: failureCopy.invalid,
      });
    await session.control(url, "older-lead", { enabled: false });
    expect(await exportLeads(ask)).toEqual({ ok: false, reason: failureCopy.olderOff });
    expect(acts()).toEqual([]);
  });
});

describe("when it doesn't work", () => {
  beforeEach(() => signIn("ops"));

  it("not deployed yet: says so, and changes nothing", async () => {
    await session.control(url, "admin-mutate", { mode: "missing" });
    expect(await setLeadStatus(ID, "won")).toEqual({ ok: false, reason: failureCopy.notReady });
    expect(next.revalidated).toEqual([]);
  });

  it("no answer: may have been saved, so it isn't called unsaved, and the page reads again", async () => {
    await session.control(url, "admin-mutate", { mode: "drop" });
    expect(await addLeadNote(ID, "A note")).toEqual({
      ok: false,
      reason: failureCopy.unconfirmed,
      unconfirmed: true,
    });
    expect(next.revalidated).toEqual(["/leads"]);
  });

  it("a request that isn't valid never leaves the admin", async () => {
    const calls = [
      revealLeadContact(ID, "full_name"),
      revealLeadContact("1", "phone"),
      exportLeads({ fresh: { ...ALL, market: "qx" }, older: [] }),
      exportLeads({ fresh: null, older: [] }),
      exportLeads({}),
      exportLeads(null),
      setLeadStatus(ID, "nurture"),
      addLeadNote(ID, "  "),
      addLeadNote(ID, "x".repeat(NOTE_MAX_LENGTH + 1)),
    ];
    for (const r of await Promise.all(calls))
      expect(r).toEqual({ ok: false, reason: failureCopy.invalid });
    expect(stack.state.functionLog).toEqual([]);
  });
});
