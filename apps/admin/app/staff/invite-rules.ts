// The invite's own rules, with no library: the form runs them in the browser and the request schema
// (contract.ts) runs the same ones on the server. Zod stays out of the page's JavaScript.

export const MAX_NAME = 120;
export const MAX_EMAIL = 254;
// eslint-disable-next-line no-control-regex -- matching control characters is the point
const CONTROL = /[\u0000-\u001f\u007f]/;

/** One line, 1 to 120 characters: the same rule as the database's. */
export function validName(name: string): boolean {
  return name.length > 0 && name.length <= MAX_NAME && !CONTROL.test(name);
}

/** The shape only, for a clear message in the form. The server also checks it as an email address. */
export function looksLikeEmail(email: string): boolean {
  return email.length <= MAX_EMAIL && /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email);
}
