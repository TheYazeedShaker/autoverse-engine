// Fixtures for public.admin_clients and public.admin_client (A15), as the migration's functions answer
// for each role: every amount, and every text about money, null without the money roles. Days are
// counted from today in Cairo. Made-up clients, brands and figures only.
import { seesMoney } from "./plans.mjs";

export const cairoToday = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Africa/Cairo" }).format(new Date());
export const day = (offset) =>
  offset === null
    ? null
    : new Date(Date.parse(`${cairoToday()}T00:00:00Z`) + offset * 86_400_000)
        .toISOString()
        .slice(0, 10);

const orgId = (n) => `46000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
/** The fixture clients' ids, by name. */
export const CLIENT_IDS = {
  yearly: orgId(1),
  openTrial: orgId(2),
  openTrialDated: orgId(3),
  trial: orgId(4),
  left: orgId(5),
  late: orgId(6),
  nothing: orgId(7),
  ours: orgId(8),
};

export const contract = (n, plan, status, over = {}) => ({
  id: `46000000-0000-4000-9000-${String(n).padStart(12, "0")}`,
  plan_id: plan,
  plan_name: plan && plan[0].toUpperCase() + plan.slice(1),
  status,
  billing_cycle: "monthly",
  currency: "USD",
  price: null,
  monthly_value: 0,
  starts: -40,
  renews: null,
  ends: null,
  trialEnds: null,
  auto_pause_on_end: false,
  notes: null,
  ...over,
});
const balance = (monthly, used, from, to, packs = 0) => ({
  period_from: day(from),
  period_to: day(to),
  monthly,
  used,
  monthly_left: Math.max(0, monthly - used),
  packs,
  total: Math.max(0, monthly - used) + packs,
});

/** One client: what it is, its contract, and the parts of its record that aren't empty. */
export function clientFixtures() {
  const yearly = contract(1, "growth", "active", {
    billing_cycle: "yearly",
    price: 10777,
    monthly_value: 950.84,
    starts: -100,
    renews: 265,
    auto_pause_on_end: true,
    notes: "Price agreed at 777 under the list",
  });
  const openTrial = { billing_cycle: "yearly", starts: -20, notes: "Billed yearly on purpose" };
  return [
    {
      id: CLIENT_IDS.yearly,
      name: "Fixture Motors",
      name_ar: "فيكستشر موتورز",
      country: "Egypt",
      billing_email: "billing@fixture-motors.test",
      notes: "Asked for a discount of 777",
      brands: [
        ["fxa", null],
        ["fixture-two", "eg"],
      ],
      live: yearly,
      past: [contract(11, "starter", "ended", { price: 377.7, starts: -300, ends: -101 })],
      items: [
        ["configurator", "fxa/alpha-01", "Alpha 01", 2, 277.7, true, -100, null],
        ["addon", "extra_seat", null, 1, 77.77, true, null, -1],
        ["production", "film", "One film", 1, 7770, false, null, null],
      ],
      overrides: [
        ["studio.seats", 9, "Paid 777 for it", null],
        ["configurator.interior", false, "Asked to hide it for now", -3],
      ],
      packs: [
        [8123, 777.77, -5, 170, "First top-up"],
        [100, 77.7, -200, -20, null],
      ],
      access: [["fxa", "alpha-01"]],
      seats: { allowed: 9, used: 3, active: 2, invited: 1, legacy: false },
      credits: balance(5000, 1240.5, -100, 264, 8000),
    },
    {
      id: CLIENT_IDS.openTrial,
      name: "Open Trial Cars",
      status: "trial",
      notes: "Met in spring",
      brands: [["fixture-three", null]],
      live: contract(2, "growth", "trial", openTrial),
      packs: [[600, 77.7, -5, 170, null]],
      credits: balance(1000, 384, -20, null),
    },
    {
      // The same trial from a database that still gives its period a last day.
      id: CLIENT_IDS.openTrialDated,
      name: "Open Trial, Dated",
      status: "trial",
      live: contract(3, "growth", "trial", openTrial),
      credits: balance(1000, 1000, -20, 344),
    },
    {
      id: CLIENT_IDS.trial,
      name: "Week Trial Cars",
      status: "trial",
      live: contract(4, "growth", "trial", { starts: -3, trialEnds: 4 }),
      credits: balance(1000, 0, -3, 27),
    },
    {
      id: CLIENT_IDS.left,
      name: "Gone Cars",
      status: "ended",
      past: [contract(5, "starter", "cancelled", { starts: -200, ends: -20 })],
      credits: balance(0, 0, null, null),
    },
    {
      id: CLIENT_IDS.late,
      name: "Late Cars",
      brands: [["fixture-one", null]],
      currency: "EGP",
      live: contract(6, "starter", "past_due", {
        currency: "EGP",
        monthly_value: 577.7,
        renews: -2,
      }),
      credits: balance(0, 0, -10, 20),
    },
    { id: CLIENT_IDS.nothing, name: "New Cars", credits: balance(0, 0, null, null) },
    {
      id: CLIENT_IDS.ours,
      name: "Fixture House",
      kind: "internal",
      credits: balance(0, 0, null, null),
    },
  ];
}

export const hides = (text) => text && /777/.test(text);
export const contractRow = (c, money) => {
  const { starts, renews, ends, trialEnds, ...rest } = c;
  return {
    ...rest,
    price: money ? c.price : null,
    monthly_value: money ? c.monthly_value : null,
    notes: !money && hides(c.notes) ? null : c.notes,
    starts_on: day(starts),
    renews_on: day(renews),
    ends_on: day(ends),
    trial_ends_on: day(trialEnds),
    trial_open_ended: c.status === "trial" && trialEnds === null,
    trial_ended: c.status === "trial" && trialEnds !== null && trialEnds < 0,
    auto_paused_for: null,
    updated_at: "2026-12-01T10:00:00+00:00",
  };
};

const base = (o) => ({
  name: o.name,
  name_ar: o.name_ar ?? null,
  kind: o.kind ?? "client",
  country: o.country ?? null,
  currency: o.currency ?? "USD",
  billing_email: o.billing_email ?? null,
  status: o.status ?? "active",
  created_at: "2026-03-01T10:00:00+00:00",
});

export function adminClients(role, all = clientFixtures()) {
  const money = seesMoney(role);
  return [...all]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((o) => {
      const c = o.live ?? o.past?.[0];
      const row = c && contractRow(c, money);
      return {
        org_id: o.id,
        ...base(o),
        brand_ids: (o.brands ?? []).map(([id]) => id).sort(),
        subscription_id: row?.id ?? null,
        plan_id: row?.plan_id ?? null,
        plan_name: row?.plan_name ?? null,
        subscription_status: row?.status ?? null,
        billing_cycle: row?.billing_cycle ?? null,
        contract_currency: row?.currency ?? null,
        starts_on: row?.starts_on ?? null,
        renews_on: row?.renews_on ?? null,
        ends_on: row?.ends_on ?? null,
        trial_ends_on: row?.trial_ends_on ?? null,
        trial_open_ended: row?.trial_open_ended ?? false,
        trial_ended: row?.trial_ended ?? false,
        price: row?.price ?? null,
        monthly_value: row?.monthly_value ?? null,
        money_withheld: !money,
      };
    });
}

/** One client's record, or null when there is no such client. */
export function adminClient(role, id, all = clientFixtures()) {
  const money = seesMoney(role);
  const o = all.find((f) => f.id === id);
  if (!o) return null;
  return {
    today: cairoToday(),
    money_withheld: !money,
    client: { id: o.id, ...base(o), notes: !money && hides(o.notes) ? null : (o.notes ?? null) },
    brands: (o.brands ?? []).map(([brand_id, market]) => ({ brand_id, brand_uuid: null, market })),
    subscription: o.live ? contractRow(o.live, money) : null,
    past_subscriptions: (o.past ?? []).map((c) => contractRow(c, money)),
    // A removed charge leaves its place empty, so the others keep their ids.
    items: (o.items ?? [])
      .flatMap((item, i) => (item ? [[i + 1, ...item]] : []))
      .map(([id, kind, ref, label, quantity, price, recurring, s, e]) => ({
        id,
        kind,
        ref,
        label,
        quantity,
        unit_price: money ? price : null,
        recurring,
        starts_on: day(s),
        ends_on: day(e),
      })),
    overrides: (o.overrides ?? []).map(([feature_key, value, reason, until]) => ({
      feature_key,
      value,
      reason: !money && hides(reason) ? null : reason,
      expires_on: day(until),
      created_at: "2026-12-01T10:00:00+00:00",
    })),
    packs: (o.packs ?? []).map(([credits, price, bought, until, note], i) => ({
      id: i + 1,
      credits: money ? credits : null,
      price: money ? price : null,
      currency: "USD",
      bought_on: day(bought),
      expires_on: day(until),
      note,
    })),
    access: (o.access ?? []).map(([brand_id, model_id]) => ({ brand_id, model_id })),
    seats: o.seats ?? { allowed: null, used: 0, active: 0, invited: 0, legacy: !o.live },
    entitlements: { org: o.id, features: {} },
    credits: o.credits,
  };
}
