// Whether the sign-in screen offers "Continue with Google". One server setting, read at request
// time: ADMIN_GOOGLE_SIGNIN, "on" shows the button, anything else (unset included) hides it. The
// owner sets it once Google is switched on for the Supabase project (docs/runbooks/admin-sign-in.md),
// so no page load asks Supabase which providers are on.

export const GOOGLE_SIGNIN_ENV = "ADMIN_GOOGLE_SIGNIN";

export function googleSignInEnabled(
  env: Readonly<Record<string, string | undefined>> = process.env,
): boolean {
  return env[GOOGLE_SIGNIN_ENV] === "on";
}
