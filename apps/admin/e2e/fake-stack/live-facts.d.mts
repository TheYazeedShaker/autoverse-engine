export const LIVE_SECRET: string;
export function resetWebsites(): void;
export function websitesChangedBy(): (string | null)[];
export function changeWebsites(
  mode: "on" | "off" | "not_saved" | "lost" | "missing",
  authorization: string | undefined,
  asked: {
    change: string;
    website: string;
    was: { allowed: boolean; blocked: boolean };
    by?: string | null;
  },
): { status: number; body: Record<string, unknown> } | null;
export function answerLive(
  mode: "normal" | "empty" | "down" | "slow" | "starting" | "not-enforced",
  authorization: string | undefined,
  part: string | null,
): { status: number; body: { sites?: unknown; protection?: unknown } & Record<string, unknown> };
