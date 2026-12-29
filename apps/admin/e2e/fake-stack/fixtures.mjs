// The fake stack's accounts: synthetic people at example.test addresses, one per staff role, plus
// every refusal case of ADR 0032 (switched off, no profile, a brand user) and the set-up cases (no
// factor yet, Google). Test values only: never a real person, address or password.
import { fixtureSecret } from "./totp.mjs";

export const FIXTURE_PASSWORD = "fixture-only-Passw0rd";

export const ROLE_ORDER = [
  "superadmin",
  "ops",
  "sales",
  "finance",
  "artist",
  "tech",
  "advisor",
  "marketing",
  "hr",
  "read_only",
];

/** The email of the fixture staff member for a role. */
export const staffEmail = (role) => `${role.replace("_", "-")}@staff.example.test`;

/** Profiles: platform_role, brand_id, brand_role, active, display_name. */
export function fixtureAccounts() {
  const accounts = ROLE_ORDER.map((role, i) => ({
    id: `00000000-0000-4000-8000-0000000000${String(i + 1).padStart(2, "0")}`,
    email: staffEmail(role),
    password: FIXTURE_PASSWORD,
    totp: fixtureSecret(staffEmail(role)),
    profile: {
      platform_role: role,
      brand_id: null,
      brand_role: null,
      active: true,
      display_name: `Fixture ${role.replace("_", " ")}`,
    },
  }));
  accounts.push(
    {
      id: "00000000-0000-4000-8000-000000000101",
      email: "switched-off@staff.example.test",
      password: FIXTURE_PASSWORD,
      totp: fixtureSecret("switched-off@staff.example.test"),
      profile: {
        platform_role: "ops",
        brand_id: null,
        brand_role: null,
        active: false,
        display_name: "Fixture switched off",
      },
    },
    {
      id: "00000000-0000-4000-8000-000000000102",
      email: "no-profile@staff.example.test",
      password: FIXTURE_PASSWORD,
      totp: fixtureSecret("no-profile@staff.example.test"),
      profile: null,
    },
    {
      id: "00000000-0000-4000-8000-000000000103",
      email: "brand-user@brand.example.test",
      password: FIXTURE_PASSWORD,
      totp: fixtureSecret("brand-user@brand.example.test"),
      profile: {
        platform_role: null,
        brand_id: "00000000-0000-4000-8000-00000000b001",
        brand_role: "brand_admin",
        active: true,
        display_name: "Fixture brand user",
      },
    },
    {
      id: "00000000-0000-4000-8000-000000000104",
      email: "new-staff@staff.example.test",
      password: FIXTURE_PASSWORD,
      // No factor yet: sets one up at the TOTP step.
      totp: null,
      profile: {
        platform_role: "ops",
        brand_id: null,
        brand_role: null,
        active: true,
        display_name: "Fixture new staff",
      },
    },
    {
      id: "00000000-0000-4000-8000-000000000105",
      email: "google-user@staff.example.test",
      password: null,
      totp: fixtureSecret("google-user@staff.example.test"),
      google: true,
      profile: {
        platform_role: "tech",
        brand_id: null,
        brand_role: null,
        active: true,
        display_name: "Fixture Google user",
      },
    },
    {
      // Invited, never signed in, and no name saved: the list must still tell them apart.
      id: "00000000-0000-4000-8000-000000000106",
      email: "invited@staff.example.test",
      password: null,
      totp: null,
      pending: true,
      profile: {
        platform_role: "sales",
        brand_id: null,
        brand_role: null,
        active: true,
        display_name: null,
      },
    },
  );
  return accounts;
}

/**
 * The catalogue's brand_markets rows the market switcher reads (A3b): two fixture brands, three
 * markets, one sold by both. The codes are ISO 3166-1 user-assigned (QX, QY, QZ), so no real market
 * is named anywhere in the tests or their screenshots.
 */
export const FIXTURE_BRAND_MARKETS = [
  { brand_id: "00000000-0000-4000-8000-00000000b001", market_code: "QX" },
  { brand_id: "00000000-0000-4000-8000-00000000b001", market_code: "QY" },
  { brand_id: "00000000-0000-4000-8000-00000000b002", market_code: "QX" },
  { brand_id: "00000000-0000-4000-8000-00000000b002", market_code: "QZ" },
];

/** A name only in the fake's lead rows: the Overview counts leads and must never show one. */
export const FIXTURE_LEAD_NAME = "Fixture Lead Person";

const totals = (brand_id, model_id, opens, sessions, used, seen, avg_seconds, devices) => ({
  brand_id,
  model_id,
  opens,
  sessions,
  used,
  seen,
  avg_seconds,
  devices,
  countries: { QX: sessions },
});

/** The Overview's reads (A6): each wrapper's area, and its rows for the arguments it is called with. */
export const OVERVIEW_READS = {
  admin_analytics_period_totals: {
    area: "analytics",
    rows: () => [
      totals("fixture-one", "m1", 800, 600, 240, 500, 200, { phone: 400, desktop: 200 }),
      totals("fixture-one", "m2", 300, 200, 60, 150, 100, { phone: 100, tablet: 100 }),
      totals("fixture-two", "m3", 134, 100, 0, null, null, { desktop: 100 }),
    ],
  },
  admin_analytics_brand_daily: {
    area: "analytics",
    rows: ({ p_from }) => [
      { brand_id: "fixture-one", day: p_from, opens: 900, sessions: 1, seen: null, used: 210 },
      { brand_id: "fixture-two", day: p_from, opens: 100, sessions: 1, seen: null, used: 70 },
    ],
  },
  admin_legacy_leads: {
    area: "leads",
    rows: ({ p_from, p_to, p_brand }) => {
      const [today, week] = { "fixture-one": [9, 49], "fixture-two": [3, 14] }[p_brand] ?? [12, 63];
      if (p_brand && p_brand !== "fixture-one" && p_brand !== "fixture-two") return [];
      const total_count = p_from === p_to ? today : week;
      return [{ full_name: FIXTURE_LEAD_NAME, phone_masked: "***", total_count }];
    },
  },
};

const minutesAgo = (n) => new Date(Date.now() - n * 60_000).toISOString();
const change = (id, minutes, area, more) => ({
  id: id + 100,
  at: minutesAgo(minutes),
  kind: area ?? "brochure",
  area,
  actor: "server",
  actor_id: null,
  actor_name: null,
  action: "update",
  target: null,
  entity_type: null,
  entity_id: null,
  entity_label: null,
  before: null,
  after: null,
  trace_id: null,
  ...more,
});

/**
 * The Overview's two lists (A6), as admin_ops_alerts and admin_audit_log answer: the rows for a role are
 * the database's choice (supabase/tests/0041 proves it), so this only stands in for its outcomes.
 */
export const SECTION_READS = {
  admin_ops_alerts: {
    area: "system",
    rows: ({ p_limit }, role) =>
      [
        {
          level: "bad",
          minutes: 12,
          title: "Fixture One M1 stopped working",
          body: "Its last 3 picture checks all failed.",
          read: false,
        },
        {
          level: "warning",
          minutes: 54,
          title: "AWS spend has passed 80% of the monthly budget",
          body: role === "superadmin" ? "USD 812.40 of a USD 1000.00 budget — 81%." : null,
          read: false,
        },
        {
          level: "info",
          minutes: 190,
          title: "Fixture Two M3 is working again",
          body: "Its pictures are loading. Nothing else to do.",
          read: true,
        },
        {
          level: "bad",
          minutes: 3000,
          title: "Fixture One M2 stopped working",
          body: null,
          read: true,
        },
      ]
        .slice(0, p_limit)
        .map(({ minutes, ...a }, i) => ({
          id: 90 - i,
          at: minutesAgo(minutes),
          kind: "unusual",
          ...a,
        })),
  },
  admin_audit_log: {
    area: "changes",
    rows: ({ p_limit, p_from, p_to, p_kind, p_before_id }, role, mayRead) =>
      [
        change(50, 6, "catalogue", {
          actor_id: "u1",
          entity_type: "public.models",
          entity_id: "ca400000-0000-4000-8000-000000000912", // catalogue.mjs, FIGURE_CARS
          entity_label: "Fixture One · M1",
        }),
        change(49, 29, "clients", {
          actor_id: "u2",
          actor_name: role === "superadmin" ? "Fixture ops" : null,
          entity_type: "public.brands",
          entity_label: "Fixture Two",
          before: { deleted_at: null },
          after: { deleted_at: "2026-01-01T00:00:00Z" },
        }),
        change(48, 70, null, {
          actor: "Fixture Old Hand",
          action: "Brochure brand kit saved: Fixture One",
          target: "fixture-one",
        }),
        change(47, 100, "access", {
          entity_type: "app_auth.role_area_access",
          entity_id: "read_only:leads",
        }),
        change(46, 4000, "catalogue", {
          action: "insert",
          entity_type: "public.option_assignments",
          entity_id: "x",
        }),
        // The audit trail's own (A7b), only for a call with a period: the Overview's has none.
        change(45, 5000, "access", {
          actor_id: "00000000-0000-4000-8000-000000000001",
          actor_name: "Fixture superadmin",
          action: "staff_admin.change_role",
          entity_type: "auth.users",
          entity_id: "00000000-0000-4000-8000-000000000003",
          before: { role: "ops" },
          after: { role: "sales" },
        }),
        change(44, 5000, "staff", {
          actor_id: "00000000-0000-4000-8000-000000000001",
          actor_name: "Fixture superadmin",
          entity_type: "public.profiles",
          entity_id: "00000000-0000-4000-8000-000000000003",
          entity_label: "Fixture sales",
          before: { active: true, platform_role: "ops" },
          after: { active: true, platform_role: "sales", _changed: ["display_name"] },
        }),
        ...Array.from({ length: 80 }, (_, i) =>
          change(43 - i, 6000 + i * 60, "catalogue", {
            actor_id: "u1",
            entity_type: "public.models",
            entity_label: `Fixture One · M${80 - i}`,
            before: { sale_status: "coming_soon" },
            after: { sale_status: "on_sale" },
          }),
        ),
      ]
        .filter((c) => (c.area === null ? role === "superadmin" : mayRead(c.area)))
        .filter((c) => p_from || c.id > 145)
        .filter((c) => !p_kind || c.kind === p_kind)
        .filter((c) => !p_before_id || c.id < p_before_id)
        .filter((c) => !p_from || (c.at.slice(0, 10) >= p_from && c.at.slice(0, 10) <= p_to))
        .slice(0, p_limit),
  },
};
