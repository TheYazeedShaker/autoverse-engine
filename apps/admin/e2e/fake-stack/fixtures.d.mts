export const FIXTURE_PASSWORD: string;
export const ROLE_ORDER: string[];
export function staffEmail(role: string): string;
export interface FixtureAccount {
  id: string;
  email: string;
  password: string | null;
  totp: string | null;
  google?: boolean;
  /** Invited and never signed in. */
  pending?: boolean;
  profile: {
    platform_role: string | null;
    brand_id: string | null;
    brand_role: string | null;
    active: boolean;
    display_name: string | null;
  } | null;
}
export function fixtureAccounts(): FixtureAccount[];
export const FIXTURE_BRAND_MARKETS: { brand_id: string; market_code: string }[];
export const FIXTURE_LEAD_NAME: string;
export const OVERVIEW_READS: Record<
  string,
  { area: string; rows: (args: Record<string, string>) => Record<string, unknown>[] }
>;
export const SECTION_READS: Record<
  string,
  {
    area: string;
    rows: (
      args: Record<string, unknown>,
      role: string,
      mayRead: (area: string) => boolean,
    ) => Record<string, unknown>[];
  }
>;
