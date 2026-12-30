// Changing a client in the fake stack: a fake of the functions of 20261231380000_clients_edit.sql, kept on top of
// clients.mjs's fixtures until the next reset, reached through admin-mutate's own handler and through client-people's
// (services/client-people/handler.ts, run as it is). This is not the database: SQL test 0078 checks that.
// `access(claims, area, action)`, `canExecute(claims, function)`.
import { randomUUID } from "node:crypto";
import { emails } from "../../../../services/client-people/email.ts";
import { handle } from "../../../../services/client-people/handler.ts";
import { clientFixtures } from "./clients.mjs";
import { SERVICE_KEY } from "./staff-admin.mjs";

const raise = (status, code, message) => ({ status, body: { code, message, details: null } });
const ok = (body) => ({ status: 200, body });
const FIRST = "somebody else changed this client first: look again";
const GONE = () => raise(404, "PT404", "no such client");
const ARCHIVED = () => raise(409, "PT409", "this client is archived: bring it back first");
const LAST = "this is the client's only owner: make somebody else an owner first";
export const FREE_BRANDS = ["free-one", "free-two-qx"];
export const PEOPLE = {
  owner: "Pat Owner",
  creator: "Kim Creator",
  invited: "invited@fixture-motors.test",
};

const person = (n, name, email, role, status) => ({
  user_id: `46000000-0000-4000-a000-${String(n).padStart(12, "0")}`,
  name,
  email,
  role,
  status,
  invited_at: "2026-11-01T10:00:00+00:00",
  joined_at: null,
  last_sign_in_at: status === "active" ? "2026-12-20T10:00:00+00:00" : null,
});

export function clientEditFake({ state, access, canExecute }) {
  let clients;
  let contacts;
  let clock;
  const tick = () => `2026-12-30T10:00:${String((clock += 1)).padStart(2, "0")}.123456+00:00`;
  function reset() {
    clock = 0;
    contacts = new Map();
    clients = clientFixtures().map((o) => ({
      ...o,
      updated_at: "2026-12-01T10:00:00.123456+00:00",
      people: [],
    }));
    clients[0].people = [
      person(1, PEOPLE.owner, "pat@fixture-motors.test", "owner", "active"),
      person(2, PEOPLE.creator, "kim@fixture-motors.test", "creator", "active"),
      person(3, "invited", PEOPLE.invited, "viewer", "invited"),
    ];
  }
  reset();

  const find = (id) => clients.find((o) => o.id === id);
  const held = () => new Set(clients.flatMap((o) => (o.brands ?? []).map(([b]) => b)));
  const hidden = (text, money) => Boolean(text) && !money && /777/.test(text);
  const seats = (o) => ({
    allowed: o.seats?.allowed ?? null,
    used: o.people.length,
    active: o.people.filter((p) => p.status === "active").length,
    invited: o.people.filter((p) => p.status === "invited").length,
    legacy: !o.live,
  });
  const loneOwner = (o, p) =>
    p.role === "owner" &&
    p.status === "active" &&
    !o.people.some((x) => x !== p && x.role === "owner" && x.status === "active");
  const put = (o, fields) => {
    Object.assign(o, fields, { updated_at: tick() });
    return ok({ id: o.id, status: o.status ?? "active", updated_at: o.updated_at, changed: true });
  };
  const named = (name, but) =>
    clients.some((o) => o !== but && o.name.toLowerCase() === name.toLowerCase());
  const SAME_NAME = () => raise(409, "PT409", "there is already a client with this name");

  /** Each: the client it is about (null when there is none), then what it does. */
  const rpcs = {
    admin_client_to_edit: (o, _a, money) =>
      ok({
        client: {
          id: o.id,
          name: o.name,
          name_ar: o.name_ar ?? null,
          kind: o.kind ?? "client",
          country: o.country ?? null,
          currency: o.currency ?? "USD",
          billing_email: o.billing_email ?? null,
          notes: hidden(o.notes, money) ? null : (o.notes ?? null),
          notes_withheld: hidden(o.notes, money),
          status: o.status ?? "active",
          updated_at: o.updated_at,
        },
        currency_fixed: Boolean(o.live || o.past),
        archived: o.status === "ended",
        contract_running: Boolean(o.live),
        archive_waits_for: [
          o.kind === "internal" && "ours",
          o.live && "contract",
          o.people.length > 0 && "people",
        ].filter(Boolean),
        brands: (o.brands ?? []).map(([brand_id, market]) => ({
          brand_id,
          market,
          studio_cars: o.access ? o.access.filter(([b]) => b === brand_id).length : 3,
          picked: Boolean(o.access),
          contact: contacts.get(brand_id) ?? {
            contact_name: null,
            contact_email: null,
            notes: null,
            notes_withheld: false,
            updated_at: null,
          },
        })),
        free_brands: FREE_BRANDS.filter((b) => !held().has(b)),
        people: o.people,
        seats: seats(o),
      }),
    admin_add_client: (_o, a) => {
      if (named(a.p_fields.name)) return SAME_NAME();
      const o = { id: randomUUID(), ...a.p_fields, people: [], credits: clients.at(-1).credits };
      clients.push(o);
      return put(o, {});
    },
    admin_update_client: (o, a, money) => {
      if (o.updated_at !== a.p_expected_updated_at) return raise(409, "PT409", FIRST);
      if ("notes" in a.p_changes && hidden(o.notes, money))
        return raise(
          409,
          "PT409",
          "these notes hold an amount you can't see, so you can't change them",
        );
      if (a.p_changes.name && named(a.p_changes.name, o)) return SAME_NAME();
      return put(o, a.p_changes);
    },
    admin_archive_client: (o, a) => {
      if (o.updated_at !== a.p_expected_updated_at) return raise(409, "PT409", FIRST);
      if (o.name !== a.p_typed_name)
        return raise(400, "22023", "the name you typed is not this client's name");
      if (o.live)
        return raise(409, "PT409", "a contract of this client is still running: end it first");
      return put(o, { was: o.status, status: "ended" });
    },
    admin_bring_back_client: (o, a) =>
      o.updated_at === a.p_expected_updated_at
        ? put(o, { status: o.was ?? "active" })
        : raise(409, "PT409", FIRST),
    admin_add_client_brand: (o, a) => {
      if (held().has(a.p_brand_id))
        return raise(409, "PT409", "another client has this brand: take it off them first");
      return put(o, { brands: [...(o.brands ?? []), [a.p_brand_id, a.p_market]] });
    },
    admin_change_client_brand_market: (o, a) => {
      const link = (o.brands ?? []).find(([b]) => b === a.p_brand_id);
      if (!link) return raise(404, "PT404", "this client doesn't have this brand");
      if (link[1] !== a.p_expected_market)
        return raise(409, "PT409", "somebody else changed this market first: look again");
      link[1] = a.p_market;
      return ok({ brand_id: a.p_brand_id, market: a.p_market, changed: true });
    },
    admin_take_off_client_brand: (o, a) => {
      const link = (o.brands ?? []).find(([b]) => b === a.p_brand_id);
      if (!link) return raise(404, "PT404", "this client doesn't have this brand");
      o.brands = o.brands.filter((x) => x !== link);
      return ok({ brand_id: a.p_brand_id, taken_off: true });
    },
    admin_set_brand_contact: (_o, a) => {
      const was = contacts.get(a.p_brand_id);
      if ((was?.updated_at ?? null) !== a.p_expected_updated_at)
        return raise(409, "PT409", "somebody else changed this contact first: look again");
      const now = {
        contact_name: null,
        contact_email: null,
        notes: null,
        ...was,
        ...a.p_changes,
        notes_withheld: false,
        updated_at: tick(),
      };
      contacts.set(a.p_brand_id, now);
      return ok({ brand_id: a.p_brand_id, updated_at: now.updated_at, changed: true });
    },
    admin_set_client_person_role: (o, a) => {
      const p = o.people.find((x) => x.user_id === a.p_user_id);
      if (!p) return raise(404, "PT404", "this person isn't on this client");
      if (loneOwner(o, p)) return raise(409, "PT409", LAST);
      p.role = a.p_role;
      return ok({ user_id: p.user_id, role: p.role, changed: true });
    },
    admin_remove_client_person: (o, a) => {
      const p = o.people.find((x) => x.user_id === a.p_user_id);
      if (!p) return raise(404, "PT404", "this person isn't on this client");
      if (loneOwner(o, p) && o.people.length > 1) return raise(409, "PT409", LAST);
      o.people = o.people.filter((x) => x !== p);
      return ok({ user_id: p.user_id, removed: true });
    },
    client_people_invite: (o, a) => {
      if (o.people.some((p) => p.email === a.p_email))
        return raise(409, "PT409", "this person is on this client already");
      const { allowed, used } = seats(o);
      if (allowed !== null && used >= allowed)
        return raise(
          409,
          "PT409",
          `every seat of this client's plan is taken (${allowed}): take somebody off first`,
        );
      const account = state.byEmail.get(a.p_email);
      if (!account) return ok({ result: "no_account" });
      o.people.push({
        ...person(0, a.p_email.split("@")[0], a.p_email, a.p_role, "invited"),
        user_id: account.id,
      });
      return ok({
        result: "invited",
        user_id: account.id,
        role: a.p_role,
        arrived: !account.pending,
      });
    },
    client_people_resend: (o, a) => {
      const p = o.people.find((x) => x.user_id === a.p_user_id);
      return p
        ? ok({ user_id: p.user_id, email: p.email, arrived: false })
        : raise(404, "PT404", "this person isn't on this client");
    },
  };
  /** What an archived client still takes. */
  const TIDY = new Set([
    "admin_client_to_edit",
    "admin_bring_back_client",
    "admin_archive_client",
    "admin_take_off_client_brand",
    "admin_remove_client_person",
  ]);

  return {
    reset,
    handles: (name) => Object.hasOwn(rpcs, name),
    /** The fixtures as they are after the changes, for the page's own reads. */
    now: () => clients.map((o) => (o.people.length > 0 ? { ...o, seats: seats(o) } : o)),
    /** One client's own fixture, for the fake that changes its contract (contract-edit.mjs). */
    raw: find,
    /** Somebody else's change, behind the page's back. */
    touch: () => void put(clients[0], { country: "Elsewhere" }),
    rpc(name, claims, args) {
      if (state.clients === "missing" || state.clientEdit === "missing")
        return raise(404, "PGRST202", "no such function");
      if (!canExecute(claims, `public.${name}`) || !access(claims, "clients", "w"))
        return raise(403, "42501", "not allowed");
      if (state.clientEdit === "down") return raise(500, "XX000", "down");
      const o = name === "admin_add_client" ? null : find(args.p_org_id);
      if (o === undefined) return GONE();
      if (o?.status === "ended" && !TIDY.has(name)) return ARCHIVED();
      return rpcs[name](o, args, access(claims, "finance", "r"));
    },
    /** The client-people function. */
    serve(request) {
      if (state.adminMutate === "missing")
        return Response.json({ code: "NOT_FOUND", message: "not found" }, { status: 404 });
      return handle(request, {
        supabaseUrl: state.url,
        anonKey: "sb_publishable_fixture",
        allowedOrigins: ["http://localhost:3100"],
        fetch,
        emails: () =>
          emails({
            supabaseUrl: state.url,
            serviceKey: SERVICE_KEY,
            fetch,
            redirectTo: "https://studio.example.test/auth/callback",
          }),
        log: (level, event, fields) => state.functionLog.push({ level, event, ...fields }),
      });
    },
  };
}
