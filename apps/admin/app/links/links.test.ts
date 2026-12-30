// The Links page: what each state allows, and its reads and server actions (POSTs anyone can send) against the
// contract fake, with admin-mutate's own handler behind it.
import { afterAll, beforeAll, beforeEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import type { StaffLinks } from "../../../../packages/engine-core/src/database.staff-links.types";
import { ROLE_ORDER, staffEmail } from "../../e2e/fake-stack/fixtures.mjs";
import { linkId } from "../../e2e/fake-stack/links.mjs";
import { createFakeStack, type FakeStack } from "../../e2e/fake-stack/server.mjs";
import * as session from "../../e2e/fake-stack/session";
import { menuEntries } from "../../lib/areas";
import type { SaveLink } from "./contract";
import { linksFailure as words } from "./copy";
import {
  DAILY_MS,
  emailHref,
  isDue,
  matches,
  maySend,
  stateOf,
  whatsAppHref,
  type StaffLink,
} from "./model";
import type { LinksAnswer } from "./read";

const next = vi.hoisted(() => ({ jar: new Map<string, string>(), flag: true }));
const asked = vi.hoisted(() => [] as string[]);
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
  isFlagEnabled: async (flag: string) => flag === "admin_links" && next.flag,
}));
// The requests themselves are check.test.ts's; here every link but the dealer's answers.
vi.mock("./check", () => ({
  checkAll: async (links: { url: string }[]) =>
    links.map((link) => {
      asked.push(link.url);
      return { link, ok: !link.url.includes("dealer") };
    }),
}));
const { checkLinks, checkLinksDaily, hideLink, saveLink } = await import("./actions");
const { loadLinks } = await import("./load");

const CHANGES = ["superadmin", "ops", "marketing"];
let stack: FakeStack;
let url: string;
const saved = { ...process.env };
let logged: string[] = [];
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
  next.flag = true;
  asked.length = 0;
  logged = [];
  for (const level of ["log", "warn", "error"] as const)
    vi.spyOn(console, level).mockImplementation((...l: unknown[]) => void logged.push(l.join(" ")));
});
const signIn = async (role: string) => {
  next.jar = await session.signInWithTotp(url, staffEmail(role));
};
const load = async () => {
  const read = await loadLinks();
  if (typeof read === "string") throw new Error(read);
  return read;
};
const named = async (name: string) => (await load()).links.find((l) => l.name === name)!;
const input = (link: StaffLink, more: Partial<SaveLink> = {}): SaveLink => ({
  id: link.id,
  group: link.group,
  name: link.name,
  purpose: link.purpose,
  audience: link.audience,
  languages: link.languages,
  url: link.url,
  access: link.access,
  offline: link.offline,
  roles: null,
  counted_as: null,
  after: null,
  expected_updated_at: link.updatedAt,
  ...more,
});

describe("one link", () => {
  const link: StaffLink = {
    id: "1",
    group: "send",
    name: "Pitch & more",
    purpose: "The short one",
    audience: "A new client",
    languages: ["en"],
    url: "https://a.example/?x=1&y=2",
    access: "open",
    offline: false,
    hidden: false,
    roles: null,
    countedAs: null,
    updatedAt: "",
    check: { ok: true, at: "" },
  };
  it("is never sent when it is down, hidden or for the team", () => {
    expect([stateOf(link), maySend(link)]).toEqual(["works", true]);
    for (const [more, state] of [
      [{ offline: true }, "offline"],
      [{ hidden: true }, "hidden"],
      [{ check: { ok: false, at: "" } }, "failing"],
      [{ group: "team" as const }, "works"],
    ] as const)
      expect([stateOf({ ...link, ...more }), maySend({ ...link, ...more })]).toEqual([
        state,
        false,
      ]);
    // Not checked, or behind a password, is no reason not to.
    expect(maySend({ ...link, check: null })).toBe(true);
    expect([
      stateOf({ ...link, access: "password" }),
      maySend({ ...link, access: "password" }),
    ]).toEqual(["password", true]);
  });
  it("goes whole into WhatsApp and an email", () => {
    expect(new URL(whatsAppHref(link)).searchParams.get("text")).toBe(
      "Pitch & more: https://a.example/?x=1&y=2",
    );
    expect(new URL(emailHref(link)).searchParams.get("body")).toBe(link.url);
  });
  it("is found by any of its words", () => {
    expect(matches(link, "client pitch")).toBe(true);
    expect(matches(link, "pitch dealer")).toBe(false);
    expect(matches(link, "")).toBe(true);
  });
});

describe("the menu", () => {
  it("has Links after the Overview, only when it is switched on", () => {
    const ids = (on: boolean) =>
      menuEntries(["overview", "leads"], on ? ["links"] : []).map((e) => e.id);
    expect(ids(true)).toEqual(["overview", "links", "leads"]);
    expect(ids(false)).toEqual(["overview", "leads"]);
  });
});

describe("who sees and does what", () => {
  it("has the database's shape", () => expectTypeOf<LinksAnswer>().toEqualTypeOf<StaffLinks>());

  it.each(ROLE_ORDER)("%s", async (role) => {
    await signIn(role);
    const may = CHANGES.includes(role);
    const { canChange, links } = await load();
    const names = links.map((l) => l.name);
    expect(canChange).toBe(may);
    expect(names.includes("Old demo")).toBe(may);
    expect(names.includes("Money sheet")).toBe(["superadmin", "finance", "sales"].includes(role));
    expect(names.includes("Pitch, in full")).toBe(role === "superadmin");
    const website = links[0]!;
    const refused = { kind: "refused", message: words.notAllowed };
    const save = await saveLink(input(website, { name: "Our website" }));
    expect(save).toEqual(may ? { kind: "done" } : refused);
    const { id, updatedAt } = await named(may ? "Our website" : "Website");
    expect(await hideLink({ id, hidden: true, expected_updated_at: updatedAt })).toEqual(
      may ? { kind: "done" } : refused,
    );
    expect(await checkLinks()).toEqual({ kind: "done" });
  });

  it("nobody while the page is off, or signed out", async () => {
    await signIn("superadmin");
    const website = await named("Website");
    next.flag = false;
    const off = { kind: "refused", message: words.pageOff };
    expect([await saveLink(input(website)), await checkLinks()]).toEqual([off, off]);
    next.flag = true;
    next.jar = new Map();
    await expect(checkLinks()).rejects.toMatchObject({
      digest: expect.stringContaining("/sign-in"),
    });
    expect(asked).toEqual([]);
  });
});

describe("a change", () => {
  beforeEach(() => signIn("marketing"));

  it("never goes over somebody else's", async () => {
    const website = await named("Website");
    await session.control(url, "links", { touch: "Website" });
    expect(await saveLink(input(website, { name: "Mine" }))).toEqual({
      kind: "refused",
      message: expect.stringMatching(/somebody else changed this first/i),
    });
    expect((await named("Website")).name).toBe("Website");
  });

  it("puts a new one in its place, once", async () => {
    const website = await named("Website");
    const fresh = input(website, {
      id: null,
      name: "New",
      url: "https://new.example/",
      after: linkId(1),
      expected_updated_at: null,
    });
    expect(await saveLink(fresh)).toEqual({ kind: "done" });
    expect((await load()).links.slice(0, 2).map((l) => l.name)).toEqual(["Website", "New"]);
    expect(await saveLink(fresh)).toMatchObject({ kind: "refused" });
  });

  it("that isn't valid never leaves the admin", async () => {
    const website = await named("Website");
    for (const bad of [
      input(website, { url: "http://a.example" }),
      input(website, { url: "https://10.0.0.1/" }),
      input(website, { name: " " }),
      { ...input(website), added_by: "me" },
      null,
    ])
      expect(await saveLink(bad)).toEqual({ kind: "refused", message: words.invalid });
    expect(stack.state.functionLog).toEqual([]);
  });
});

describe("a link for the owner only", () => {
  it.each(["ops", "marketing"])("isn't there for %s, also by its id and address", async (role) => {
    await signIn("superadmin");
    const owners = await named("Pitch, in full");
    expect(owners.roles).toEqual(["superadmin"]);
    await signIn(role);
    const { id, updatedAt } = owners;
    const gone = { kind: "refused", message: expect.stringMatching(/no such link/i) };
    expect(await saveLink(input(owners))).toEqual(gone);
    expect(await hideLink({ id, hidden: true, expected_updated_at: updatedAt })).toEqual(gone);
    const mine = { id: null, expected_updated_at: null, name: "Mine" };
    expect(await saveLink(input(owners, mine))).toEqual({ kind: "done" });
    expect(
      await saveLink(input(owners, { ...mine, url: "https://b.example", roles: ["superadmin"] })),
    ).toMatchObject({ kind: "refused", message: expect.stringMatching(/your own role/i) });
    await signIn("superadmin");
    expect(await named("Pitch, in full")).toEqual(owners);
  });
});

describe("the check when the page opens", () => {
  it("is due after a day, or when there never was one, and not for one taken down", () => {
    const now = Date.parse("2026-12-30T12:00:00Z");
    const due = (at: string | null, offline = false) => isDue(offline, at, DAILY_MS, now);
    expect([
      due("2026-12-29T12:00:01.123456+00:00"),
      due("2026-12-29T11:59:59.123456+00:00"),
      due(null),
      due(null, true),
    ]).toEqual([false, true, true, false]);
  });

  it("asks what was never checked, or days ago, once for everybody that day", async () => {
    for (const when of ["never", "old"]) {
      asked.length = 0;
      await session.control(url, "links", { checked: when });
      await signIn("artist");
      expect(await checkLinksDaily()).toEqual({ kind: "done" });
      expect(asked, when).toHaveLength(7);
      // A colleague who sees the same links opens the page next: nobody is asked again.
      await signIn("hr");
      expect(await checkLinksDaily()).toEqual({ kind: "done" });
      expect(asked, when).toHaveLength(7);
    }
    expect(stateOf(await named("Demo dealer website"))).toBe("failing");
  });

  it("leaves alone what was checked today, which Check now asks again", async () => {
    await signIn("artist");
    expect(await checkLinksDaily()).toEqual({ kind: "done" });
    expect(asked).toHaveLength(0);
    await checkLinks();
    expect(asked).toHaveLength(7);
  });

  it("nobody while the page is off", async () => {
    await session.control(url, "links", { checked: "never" });
    await signIn("artist");
    next.flag = false;
    expect(await checkLinksDaily()).toEqual({ kind: "refused", message: words.pageOff });
    expect(asked).toHaveLength(0);
  });
});

describe("check now", () => {
  it("asks once for each link the person sees, but not for one taken down, and keeps it", async () => {
    await signIn("artist");
    expect(await checkLinks()).toEqual({ kind: "done" });
    expect(asked).toHaveLength(7);
    expect(asked.join()).not.toMatch(/prices|sheet|old/);
    expect(stateOf(await named("Pitch, the intro"))).toBe("works");
    // Pressed again at once: nobody is asked again.
    expect(await checkLinks()).toEqual({ kind: "done" });
    expect(asked).toHaveLength(7);
  });

  it("logs counts, never an address or a word of a link", async () => {
    await signIn("ops");
    await checkLinks();
    await saveLink(input(await named("Company profile"), { purpose: "Words of ours" }));
    const all = JSON.stringify([logged, stack.state.functionLog]);
    expect(all).toContain("staff_links_checked");
    expect(all).not.toMatch(/studio\.example|Words of ours|Company profile/);
  });

  it("says so when the list can't be read", async () => {
    await signIn("ops");
    await session.control(url, "links", { mode: "missing" });
    expect(await loadLinks()).toBe("missing");
    expect(await checkLinks()).toEqual({ kind: "refused", message: words.notChecked });
  });
});
