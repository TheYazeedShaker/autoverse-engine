// STAFF_INVITE_REDIRECT: where the invite email's link lands, the admin's /welcome page. It signs
// nobody in: Auth puts the invite's session in the address, and that page drops it. It must be an absolute https URL (http only for localhost) on one of the admin's own origins
// (ADMIN_ORIGINS), so a typo can never send a new staff member's sign-in link to another site.
// Anything else is a deploy mistake: the function answers 503 until it is fixed.

export function inviteRedirectFor(
  raw: string | undefined,
  adminOrigins: readonly string[],
): string | null {
  const value = raw?.trim();
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) return null;
  if (url.username || url.password || url.hash) return null;
  if (!adminOrigins.includes(url.origin.toLowerCase())) return null;
  return url.toString();
}
