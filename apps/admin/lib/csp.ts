// The admin's Content-Security-Policy, set by the proxy on every page with a fresh nonce. The
// session cookies are readable by the page's scripts (the browser sign-in steps need that), so the
// policy is what stops an injected script: only scripts carrying this request's nonce run, and the
// page can talk only to itself and to Supabase. Next reads the nonce from the request's copy of
// this header and stamps it on its own scripts, which is why every admin page renders per request.

/** The header the proxy sets on the page and on the request, where a page finds its nonce. */
export const CSP_HEADER = "content-security-policy";

/** This request's nonce, for a script a page writes itself; undefined when there is no policy. */
export function nonceFrom(policy: string | null): string | undefined {
  return /'nonce-([A-Za-z0-9+/=]+)'/.exec(policy ?? "")?.[1];
}

/** A fresh nonce for one request: 128 random bits, base64. */
export function newNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}

/**
 * @param supabaseUrl the project's URL, the one other origin the sign-in steps call (null when the
 *   admin isn't configured: then only the page's own origin).
 * @param dev `next dev` needs eval for its refresh runtime; production never gets it.
 */
export function contentSecurityPolicy(
  nonce: string,
  supabaseUrl: string | null,
  dev = false,
): string {
  const supabase = supabaseUrl ? ` ${new URL(supabaseUrl).origin}` : "";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // Styles stay open: React writes style attributes, and a style can't run code.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self'${supabase}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}
