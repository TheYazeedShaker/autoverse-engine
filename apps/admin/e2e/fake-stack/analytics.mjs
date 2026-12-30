// The Analytics page's reads (A19b), as A5's wrappers answer: rows that depend on the dates asked for, so
// a period and the one before it differ. Fixture brands and models only, no real one.

import { FIGURE_CARS } from "./catalogue.mjs";

const DAY_MS = 86_400_000;
const dayAt = (time) => new Date(time).toISOString().slice(0, 10);
/** Cairo's clock, read as if it were UTC: the page asks up to today in Cairo, which starts before UTC's. */
const cairoNow = () =>
  Date.parse(
    `${new Date().toLocaleString("sv-SE", { timeZone: "Africa/Cairo" }).replace(" ", "T")}Z`,
  );

const MODELS = [
  { brand_id: "fxa", model_id: "alpha-01", weight: 40, usedRate: 0.02 },
  { brand_id: "fxa", model_id: "alpha-02", weight: 20, usedRate: 0.1 },
  { brand_id: "fixture-two", model_id: "beta", weight: 10, usedRate: 0.6 },
  // Enough models that the list has a "Show all".
  ...Array.from({ length: 10 }, (_, i) => ({
    brand_id: "fixture-two",
    model_id: `gamma-${i + 1}`,
    weight: 1,
    usedRate: 0.5,
  })),
];

/** The first day the fixture has: 100 days before today, UTC. */
export const historyStart = (now = Date.now()) => dayAt(now - 100 * DAY_MS);

/** One row per model per day, from the first day to today. The weekend is busier; `seen` starts late. */
function daily(from, to) {
  const rows = [];
  const start = historyStart();
  const today = dayAt(cairoNow());
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += DAY_MS) {
    const day = dayAt(t);
    if (day < start || day > today) continue;
    const n = t / DAY_MS;
    for (const m of MODELS) {
      const opens = m.weight * (8 + (n % 7) + Math.floor((n % 100) / 10));
      const used = Math.round(opens * m.usedRate);
      rows.push({
        ...m,
        day,
        opens,
        sessions: Math.ceil(opens * 0.9),
        used,
        seen: day >= "2026-11-18" ? Math.round((opens + used) / 2) : null,
      });
    }
  }
  return rows;
}

const sum = (rows, key) => rows.reduce((n, r) => n + (r[key] ?? 0), 0);
const seenOf = (rows) => (rows.every((r) => r.seen === null) ? null : sum(rows, "seen"));

export const ANALYTICS_READS = {
  admin_analytics_period_totals: {
    area: "analytics",
    rows: ({ p_from, p_to }) => {
      const all = daily(p_from, p_to);
      return MODELS.flatMap((m) => {
        const mine = all.filter((r) => r.brand_id === m.brand_id && r.model_id === m.model_id);
        if (mine.length === 0) return [];
        const sessions = sum(mine, "sessions");
        const used = sum(mine, "used");
        return [
          {
            brand_id: m.brand_id,
            model_id: m.model_id,
            opens: sum(mine, "opens"),
            sessions,
            seen: seenOf(mine),
            used,
            avg_seconds: 48.5,
            used_avg_seconds: used > 0 ? 84 : null,
            used_timed_sessions: used,
            // Two spellings of one colour, and a car nobody changed.
            colours: used > 0 ? { Pearl_White: used * 2, "pearl-white": used, dusk: used } : null,
            trims: used > 0 ? { top_line: used, base: used * 3 } : null,
            devices: { phone: sessions, tablet: Math.round(sessions / 10), desktop: used },
            countries: { EG: sessions, SA: used },
            cities: {
              "Cairo, EG": Math.round(sessions / 2),
              "Alexandria, EG": used,
              other: sessions,
            },
            top_sites: { "direct / unknown": sessions },
          },
        ];
      });
    },
  },
  admin_analytics_brand_daily: {
    area: "analytics",
    rows: ({ p_from, p_to }) => {
      const byBrandDay = new Map();
      for (const r of daily(p_from, p_to)) {
        const key = `${r.brand_id} ${r.day}`;
        byBrandDay.set(key, [...(byBrandDay.get(key) ?? []), r]);
      }
      return [...byBrandDay.values()]
        .map((rows) => ({
          brand_id: rows[0].brand_id,
          day: rows[0].day,
          opens: sum(rows, "opens"),
          sessions: sum(rows, "sessions"),
          seen: seenOf(rows),
          used: sum(rows, "used"),
        }))
        .sort((a, b) => a.brand_id.localeCompare(b.brand_id) || a.day.localeCompare(b.day));
    },
  },
  admin_analytics_weekday_hour_opens: {
    area: "analytics",
    rows: ({ p_brand }) =>
      Array.from({ length: 7 * 17 }, (_, i) => {
        const [dow, hour] = [Math.floor(i / 17), 7 + (i % 17)];
        const opens = hour === 21 && dow === 4 ? 1234 : (hour - 6) * (dow + 2) * 3;
        return { dow, hour, opens: p_brand ? Math.ceil(opens / 2) : opens };
      }),
  },
  admin_analytics_car_names: {
    area: "analytics",
    rows: () =>
      [
        { brand_id: "fxa", model_id: "alpha-01", brand_name: "Fixture A", model_name: "Alpha One" },
        { brand_id: "fxa", model_id: "alpha-02", brand_name: "Fixture A", model_name: null },
        {
          brand_id: "fixture-two",
          model_id: "beta",
          brand_name: null,
          model_name: "Beta Official",
        },
      ].map((r) => ({ ...r, model_name_ar: null })),
  },
  // Four a day for one brand and one for the other, and price requests that don't count.
  admin_analytics_lead_counts: {
    area: "analytics",
    rows: ({ p_from, p_to }) => {
      const days = daily(p_from, p_to).length / MODELS.length;
      const recent = p_to >= dayAt(Date.now() - DAY_MS) ? 2 : 1;
      const row = (brand_id, model_id, kind, requests) => ({
        source: "legacy-configurator",
        brand_id,
        model_id,
        kind,
        requests,
      });
      return days === 0
        ? []
        : [
            row("fixture-two", "beta", "test_drive", days),
            row("fxa", "alpha-01", "build_price", 777),
            row("fxa", "alpha-01", "test_drive", 4 * days * recent),
          ];
    },
  },
  admin_ops_traffic: {
    area: "system",
    rows: ({ p_from, p_to }) => {
      const start = Date.parse(`${p_from}T00:00:00Z`);
      const end = Math.min(Date.parse(`${p_to}T00:00:00Z`) + DAY_MS, cairoNow());
      const step = p_to > dayAt(start + DAY_MS) ? DAY_MS : DAY_MS / 24;
      const rows = [];
      for (let t = start, i = 0; t < end; t += step, i++) {
        if (i === 3) continue; // one that wasn't recorded
        rows.push({
          at: new Date(t).toISOString().replace(".000Z", "+00:00"),
          requests: 4000 + i,
          problems: i % 5,
          opens: 300,
          median_ms: i % 4 === 0 ? 260 : 90 + i,
          slow_ms: 700 + (i % 6) * 90,
        });
      }
      return rows;
    },
  },
  admin_ops_failing_streaks: { area: "system", rows: () => [] },
  admin_analytics_cars: {
    area: "analytics",
    rows: () =>
      FIGURE_CARS.map((c) => ({
        brand_key: c.brand_key,
        model_key: c.model_key,
        market_code: c.market_code,
        markets: c.markets,
        car_id: c.model_id,
        car_name: c.model_name,
        brand_slug: c.brand_key,
        brand_name: c.brand_name,
      })),
  },
  admin_analytics_car_daily: {
    area: "analytics",
    rows: ({ p_from, p_to, p_brand, p_model }) =>
      daily(p_from, p_to)
        .filter((r) => (!p_brand || r.brand_id === p_brand) && (!p_model || r.model_id === p_model))
        .map(({ brand_id, model_id, day, opens, sessions, seen, used }) => ({
          brand_id,
          model_id,
          day,
          opens,
          sessions,
          seen,
          used,
        })),
  },
  admin_ops_uptime: {
    area: "system",
    rows: () => [
      { brand_id: "fxa", model_id: "alpha-01", checks: 8000, ok: 7992, percent: 99.9 },
      { brand_id: "fixture-two", model_id: "beta", checks: 2000, ok: 1998, percent: 99.9 },
    ],
  },
};

/** The three reads the live project gets last: the fake can be without them, or fail them alone. */
export const LATE_READS = [
  "admin_analytics_car_names",
  "admin_analytics_lead_counts",
  "admin_ops_traffic",
];

/** The two reads of 20261231120000_analytics_car_markets.sql, later still. */
export const CAR_READS = ["admin_analytics_cars", "admin_analytics_car_daily"];
