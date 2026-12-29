// The Analytics page's reads (A19b), as A5's wrappers answer: rows that depend on the dates asked for, so
// a period and the one before it differ. Fixture brands and models only, no real one.

const DAY_MS = 86_400_000;
const dayAt = (time) => new Date(time).toISOString().slice(0, 10);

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
  const today = dayAt(Date.now());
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
            devices: { phone: sessions, tablet: Math.round(sessions / 10), desktop: used },
            countries: { EG: sessions, SA: used },
            cities: {
              "Cairo, EG": Math.round(sessions / 2),
              "Alexandria, EG": used,
              other: sessions,
            },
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
  admin_ops_uptime: {
    area: "system",
    rows: () => [
      { brand_id: "fxa", model_id: "alpha-01", checks: 8000, ok: 7992, percent: 99.9 },
      { brand_id: "fixture-two", model_id: "beta", checks: 2000, ok: 1998, percent: 99.9 },
    ],
  },
};

/** Whether a call is this page's: the Overview (A6) reads two of the same functions its own way. */
export function isAnalyticsRead(name, args, url) {
  if (!Object.hasOwn(ANALYTICS_READS, name)) return false;
  if (name === "admin_analytics_period_totals") return args.p_from !== args.p_to;
  if (name === "admin_analytics_brand_daily") return url.searchParams.has("limit");
  return true;
}
