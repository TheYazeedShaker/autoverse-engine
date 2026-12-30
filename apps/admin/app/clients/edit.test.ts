// @vitest-environment node
// The Clients page's changes: server actions anyone can send a POST to, against the contract fake with
// admin-mutate's and client-people's own handlers behind it.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CLIENT_LENGTHS } from "../../../../packages/engine-core/src/database.clients-edit.types";
import { CLIENT_IDS } from "../../e2e/fake-stack/clients.mjs";
import { ROLE_ORDER, staffEmail } from "../../e2e/fake-stack/fixtures.mjs";
import { createFakeStack, type FakeStack } from "../../e2e/fake-stack/server.mjs";
import * as session from "../../e2e/fake-stack/session";
import { changeLine } from "../../lib/overview/words";
import type { Change } from "../../lib/overview/sections";
import { ClientsRequest } from "./contract";
import { clientsFailure as words, editCopy } from "./edit-copy";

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
const { changeClient } = await import("./actions");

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
  next.flags = new Set(["admin_clients", "admin_clients_edit"]);
  logged = [];
  for (const level of ["log", "warn", "error"] as const)
    vi.spyOn(console, level).mockImplementation((...l: unknown[]) => void logged.push(l.join(" ")));
});
const signIn = async (role: string) => {
  next.jar = await session.signInWithTotp(url, staffEmail(role));
};
const ORG = CLIENT_IDS.nothing;
const PERSON = "46000000-0000-4000-a000-000000000003";
const SEEN = "2026-12-01T10:00:00.123456+00:00";
const refused = (message: string) => ({ kind: "refused", message });
/** One good request of each kind, against the fixtures. */
const requests: Record<ClientsRequest["action"], ClientsRequest["input"]> = {
  add_client: { name: "A New One" },
  update_client: {
    organisation_id: ORG,
    changes: { country: "Fixture Land" },
    expected_updated_at: SEEN,
  },
  archive_client: { organisation_id: ORG, typed_name: "New Cars", expected_updated_at: SEEN },
  bring_back_client: { organisation_id: CLIENT_IDS.left, expected_updated_at: SEEN },
  add_client_brand: { organisation_id: ORG, brand_id: "free-one", market: null },
  change_client_brand_market: {
    organisation_id: CLIENT_IDS.late,
    brand_id: "fixture-one",
    market: "eg",
    expected_market: null,
  },
  take_off_client_brand: {
    organisation_id: CLIENT_IDS.late,
    brand_id: "fixture-one",
    expected_market: null,
  },
  set_brand_contact: {
    organisation_id: CLIENT_IDS.late,
    brand_id: "fixture-one",
    changes: { contact_email: "sam@late-cars.test" },
    expected_updated_at: null,
  },
  set_client_person_role: {
    organisation_id: CLIENT_IDS.yearly,
    user_id: PERSON,
    role: "creator",
    expected_role: "viewer",
  },
  remove_client_person: {
    organisation_id: CLIENT_IDS.yearly,
    user_id: PERSON,
    expected_role: "viewer",
  },
  invite: {
    organisation_id: CLIENT_IDS.yearly,
    email: "someone@fixture-motors.test",
    role: "viewer",
  },
  resend: { organisation_id: CLIENT_IDS.yearly, user_id: PERSON },
};
const sent = () =>
  stack.state.log.filter(
    (r) => /functions\/v1\/(admin-mutate|client-people)$/.test(r.path) && r.method === "POST",
  ).length;

describe("the Clients page's changes", () => {
  it("each does what it says, for the owner, operations and sales alone", async () => {
    for (const role of ROLE_ORDER) {
      await session.control(url, "reset");
      await signIn(role);
      const may = ["superadmin", "ops", "sales"].includes(role);
      for (const [action, input] of Object.entries(requests)) {
        await session.control(url, "clients", { fresh: true });
        const answer = await changeClient({ action, input });
        if (may) expect(answer.kind, `${role} ${action} ${JSON.stringify(answer)}`).toBe("done");
        else expect(answer, `${role} ${action}`).toEqual(refused(words.notAllowed));
      }
      if (!may) expect(sent()).toBe(0);
    }
  }, 60_000);

  it("a new client's id comes back, so its page can open", async () => {
    await signIn("sales");
    const answer = await changeClient({ action: "add_client", input: { name: "A New One" } });
    expect(answer).toMatchObject({ kind: "done", id: expect.stringMatching(/^[0-9a-f-]{36}$/) });
  });

  it("nothing is sent with the page or its forms off, signed out, or for a bad request", async () => {
    await signIn("sales");
    const good = { action: "resend", input: requests.resend };
    for (const flag of ["admin_clients", "admin_clients_edit"]) {
      next.flags.delete(flag);
      expect(await changeClient(good)).toEqual(refused(words.pageOff));
      next.flags.add(flag);
    }
    for (const bad of [
      null,
      { action: "delete_client", input: { organisation_id: ORG } },
      {
        action: "update_client",
        input: { ...requests.update_client, changes: { status: "ended" } },
      },
      { action: "add_client", input: { name: " " } },
      { action: "invite", input: { ...requests.invite, email: "nobody" } },
      { action: "resend", input: { organisation_id: ORG } },
    ])
      expect(await changeClient(bad)).toEqual(refused(words.invalid));
    expect(sent()).toBe(0);
  });

  it("a function that isn't deployed is said so, for both of them", async () => {
    await signIn("sales");
    await session.control(url, "admin-mutate", { mode: "missing" });
    for (const action of ["add_client", "invite"] as const)
      expect(await changeClient({ action, input: requests[action] })).toEqual(
        refused(words.notReady),
      );
  });

  it("no name, address or note is ever logged", async () => {
    await signIn("sales");
    for (const action of ["add_client", "set_brand_contact", "invite"] as const)
      await changeClient({ action, input: requests[action] });
    const lines = logged.join("\n") + JSON.stringify(stack.state.functionLog);
    expect(lines).toContain("client-people");
    expect(lines).not.toMatch(/New One|@fixture-motors|@late-cars/);
  });
});

describe("the words", () => {
  it("say what taking a brand off closes, by how the cars were chosen", () => {
    const off = editCopy.brand.offConsequence;
    expect(off("B", "C", 3, false)).toContain("N-Gen closes its 3 cars for everybody at C");
    expect(off("B", "C", 3, true)).toContain("Its 3 cars stay open in N-Gen");
    expect(off("B", "C", 1, true)).toContain("Its 1 car stays open");
    expect(off("B", "C", 0, false)).toContain("no car of B open");
  });

  it("the history has a sentence for each, and names the client", () => {
    for (const action of ["added", "changed", "archived", "brought_back", "contact_changed"]
      .concat(["person_invited", "person_asked_again", "person_role", "person_removed"])
      .map((a) => `client.${a}`))
      expect(
        changeLine({ area: "clients", action, target: "C", actor_name: "P" } as Change),
        action,
      ).toEqual({ who: "P", what: expect.stringMatching(/client|brand/), where: "C" });
  });

  it("the request takes texts as long as the database does, and no longer", () => {
    const ok = (changes: object) =>
      ClientsRequest.safeParse({
        action: "update_client",
        input: { organisation_id: ORG, changes, expected_updated_at: SEEN },
      }).success;
    for (const field of ["name", "name_ar", "country", "notes"] as const) {
      expect(ok({ [field]: "x".repeat(CLIENT_LENGTHS[field]) }), field).toBe(true);
      expect(ok({ [field]: "x".repeat(CLIENT_LENGTHS[field] + 1) }), field).toBe(false);
    }
  });
});
