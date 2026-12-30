// NGEN_INVITE_REDIRECT: where the emails' links land, the AI Studio's own address. A typo would send a
// client's sign-in to another site, so it must be an absolute https URL (http only for localhost) with
// no user, password or #. Auth checks it too: an address that isn't on its list of allowed redirect
// URLs is replaced by the project's Site URL. Anything else: the function answers 503 until it is fixed.

export function studioRedirect(raw: string | undefined): string | null {
  let url: URL;
  try {
    url = new URL(raw?.trim() ?? "");
  } catch {
    return null;
  }
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) return null;
  return url.username || url.password || url.hash ? null : url.toString();
}
