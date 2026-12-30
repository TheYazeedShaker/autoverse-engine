// Each role's notifications in the bell, as supabase/migrations/20261231320000_role_notifications.sql answers them:
// only the role's own kinds, no requester's name, and a read mark for one person (supabase/tests/0072 proves the
// real one). Made-up cars and companies only.

const HOUR = 3_600_000;
const ago = (hours) => new Date(Date.now() - hours * HOUR).toISOString();
const day = (from) => new Date(Date.now() + from * 24 * HOUR).toISOString().slice(0, 10);
const EMPTY = {
  urgent: false,
  lead: null,
  model_id: null,
  brand: null,
  car: null,
  market: null,
  lead_type: null,
  city: null,
  org_id: null,
  client: null,
  tokens_left: null,
  until: null,
  renews: null,
  invoice_number: null,
  changed_since: null,
};
const ORG = "5ce00000-0000-4000-8000-000000000001";
const car = (n, name) => ({
  model_id: `ca400000-0000-4000-8000-00000000000${n}`,
  brand: "Lumora",
  car: name,
  market: "QX",
});

const LEADS = () => [
  {
    key: "lead_new:00000000-0000-4000-8000-0000000a0001",
    kind: "lead_new",
    at: ago(2),
    lead: "00000000-0000-4000-8000-0000000a0001",
    ...car(2, "Vela 3"),
    lead_type: "test_drive",
    city: "Fixture City",
  },
  {
    key: "lead_waiting:older-12",
    kind: "lead_waiting",
    at: ago(6),
    urgent: true,
    lead: "older-12",
    ...car(2, "Vela 3"),
    lead_type: "quote",
  },
];
const TOKENS = () => [
  {
    key: `tokens_low:${ORG}:2026-12-01`,
    kind: "tokens_low",
    at: ago(4),
    org_id: ORG,
    client: "Fixture Motors",
    tokens_left: 180,
    until: day(9),
    renews: true,
  },
  {
    key: "tokens_out:5ce00000-0000-4000-8000-000000000002:2026-12-01",
    kind: "tokens_out",
    at: ago(30),
    urgent: true,
    org_id: "5ce00000-0000-4000-8000-000000000002",
    client: "Second Client",
    tokens_left: 0,
    renews: false,
  },
];
const INVOICES = () => [
  {
    key: "invoice_late:47000000-0000-4000-8000-000000000004",
    kind: "invoice_late",
    at: ago(20),
    org_id: ORG,
    client: "Fixture Motors",
    until: day(-1),
    invoice_number: "NM-2026-0004",
  },
];
const BROCHURES = () => [
  {
    key: "brochure_check:ca400000-0000-4000-8000-000000000002:QX:new",
    kind: "brochure_check",
    at: ago(8),
    ...car(2, "Vela 3"),
    changed_since: false,
  },
  {
    key: "brochure_check:ca400000-0000-4000-8000-000000000001:QX:1796860800",
    kind: "brochure_check",
    at: ago(9),
    ...car(1, "K 9"),
    changed_since: true,
  },
];
const OF = {
  superadmin: () => [...LEADS(), ...TOKENS(), ...BROCHURES()],
  sales: LEADS,
  finance: INVOICES,
  ops: TOKENS,
  marketing: BROCHURES,
};
const raise = (status, code) => ({
  status,
  body: { code, message: "refused", details: null, hint: null },
});

export function notificationsFake({ state, role }) {
  let read = new Map();
  const of = (claims) =>
    (state.notifications === "empty" ? [] : (OF[role(claims)]?.() ?? []))
      .map((n) => ({ ...EMPTY, ...n, read: read.get(claims.sub)?.has(n.key) ?? false }))
      .sort((a, b) => b.at.localeCompare(a.at));
  const rpcs = {
    admin_notifications: of,
    admin_mark_notifications_read: (claims, { p_keys }) => {
      const mine = read.get(claims.sub) ?? new Set();
      const fresh = of(claims).filter((n) => p_keys.includes(n.key) && !mine.has(n.key));
      read.set(claims.sub, new Set([...mine, ...fresh.map((n) => n.key)]));
      return { marked: fresh.length };
    },
  };
  return {
    reset: () => void (read = new Map()),
    handles: (name) => Object.hasOwn(rpcs, name),
    rpc(name, claims, args) {
      if (state.notifications === "missing") return raise(404, "PGRST202");
      if (!claims || !role(claims)) return raise(403, "42501");
      if (state.notifications === "down") return raise(500, "XX000");
      return { status: 200, body: rpcs[name](claims, args) };
    },
  };
}
