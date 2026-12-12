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
