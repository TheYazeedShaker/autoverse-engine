// Fixtures for public.admin_plans (A15), as the migration's function answers: every price null, and
// money_withheld true, for a role that may not see amounts. Made-up figures only.

export const seesMoney = (role) => ["superadmin", "finance", "advisor"].includes(role);

const feature = (key, product_key, label, kind, help = null) => ({
  key,
  product_key,
  label,
  label_ar: null,
  kind,
  choices: kind === "choice" ? ["2k", "4k"] : null,
  help,
});

const FEATURES = [
  feature("configurator.cars_max", "configurator", "Models online", "number"),
  feature("configurator.interior", "configurator", "Interior view", "flag"),
  feature("studio.enabled", "studio", "AI Studio", "flag"),
  feature("studio.seats", "studio", "Seats", "number", "People who can sign in to the AI Studio"),
  feature("studio.credits_monthly", "studio", "Credits a month", "number"),
  feature("studio.max_output", "studio", "Largest output", "choice"),
];

const PLANS = [
  ["starter", "Starter", "One car to begin with", 577.7, 5777, 1, [2, false, false, 2, 0, "2k"]],
  ["growth", "Growth", null, 1777.1, 17771, 4, [10, true, true, 5, 5000, "4k"]],
  ["enterprise", "Enterprise", null, null, null, 0, [null, true, true, null, 20000, "4k"]],
];

export function adminPlans(role, empty = false) {
  const money = seesMoney(role);
  return {
    money_withheld: !money,
    plans: (empty ? [] : PLANS).map(
      ([id, name, description, month, year, contracts, values], i) => ({
        id,
        name,
        description,
        price_monthly: money ? month : null,
        price_yearly: money ? year : null,
        currency: money ? "USD" : null,
        active: true,
        sort: 10 * (i + 1),
        updated_at: "2026-12-01T10:00:00+00:00",
        contracts,
        features: Object.fromEntries(FEATURES.map((f, j) => [f.key, values[j]])),
      }),
    ),
    products: empty
      ? []
      : [
          { key: "configurator", name: "Configurators" },
          { key: "studio", name: "AI Studio" },
        ],
    features: empty ? [] : FEATURES,
  };
}

/** What a plan gives, by feature; {} for none. */
export const planGives = (plan) => {
  const values = PLANS.find(([id]) => id === plan)?.[6];
  return values ? Object.fromEntries(FEATURES.map((f, j) => [f.key, values[j]])) : {};
};
export const PLAN_FEATURES = FEATURES;
