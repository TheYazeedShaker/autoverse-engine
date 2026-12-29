export const LIVE_SECRET: string;
export function answerLive(
  mode: "normal" | "empty" | "down" | "slow" | "starting" | "not-enforced",
  authorization: string | undefined,
  part: string | null,
): { status: number; body: { sites?: unknown; protection?: unknown } & Record<string, unknown> };
