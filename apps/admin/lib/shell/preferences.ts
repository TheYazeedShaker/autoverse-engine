// The shell's two display preferences (A3b), each a cookie the browser writes and the server reads, so
// the first render is already right: the theme (light, dark, or the device's when unset) and the
// sidebar folded or open on a desktop. Neither is personal data, a permission or a secret.

export const THEME_COOKIE = "admin_theme";
export const SIDEBAR_COOKIE = "admin_sidebar";
/** A year, like the market. */
export const PREFERENCE_MAX_AGE = 60 * 60 * 24 * 365;

export type Theme = "light" | "dark";

/** The chosen theme, or null to follow the device. */
export function readTheme(value: string | undefined): Theme | null {
  return value === "light" || value === "dark" ? value : null;
}

export function readSidebarCollapsed(value: string | undefined): boolean {
  return value === "collapsed";
}

/** Where the admin runs, from the deployment (Vercel's VERCEL_ENV); anything else is Local. */
export type Environment = "production" | "preview" | "local";

export function deploymentEnvironment(
  env: Readonly<Record<string, string | undefined>> = process.env,
): Environment {
  if (env.VERCEL_ENV === "production") return "production";
  if (env.VERCEL_ENV === "preview") return "preview";
  return "local";
}
