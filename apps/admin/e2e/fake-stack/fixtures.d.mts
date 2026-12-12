export const FIXTURE_PASSWORD: string;
export const ROLE_ORDER: string[];
export function staffEmail(role: string): string;
export interface FixtureAccount {
  id: string;
  email: string;
  password: string | null;
  totp: string | null;
  google?: boolean;
  profile: {
    platform_role: string | null;
    brand_id: string | null;
    brand_role: string | null;
    active: boolean;
    display_name: string;
  } | null;
}
export function fixtureAccounts(): FixtureAccount[];
export const FIXTURE_BRAND_MARKETS: { brand_id: string; market_code: string }[];
