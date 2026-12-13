import { PREFERENCE_MAX_AGE } from "../../lib/shell/preferences";

/** Writes a display preference (theme, sidebar) for the server to read on the next request. */
export function writePreference(name: string, value: string): void {
  const secure = window.location.protocol === "https:" ? "; secure" : "";
  document.cookie = `${name}=${value}; path=/; max-age=${PREFERENCE_MAX_AGE}; samesite=lax${secure}`;
}
