// What both the browser and the server know of a typed cost and a rate. No validator here: it would make the
// page heavier than its limit (contract.ts has it, for the server).

import { withoutGroups } from "../../../lib/typed-number";

/** The costs a person types. Amazon, Anthropic and the AI providers are read by the daily run. */
export const TYPED = [
  "railway",
  "supabase",
  "vercel",
  "domains",
  "production",
  "salaries",
  "other",
] as const;
export const NOTE_MAX = 2000;
export const RATE_MAX = 10_000;

/** "1,234.50" as a number with at most so many decimals; null for anything else. */
export function readNumber(text: string, places: number): number | null {
  const plain = withoutGroups(text);
  return new RegExp(`^\\d{1,12}(\\.\\d{1,${places}})?$`).test(plain) ? Number(plain) : null;
}
