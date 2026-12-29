export const SYSTEM_READS: readonly string[];
export function answerSystem(
  mode: "normal" | "empty" | "down" | "missing" | "slow",
  name: string,
  args: { p_days?: number },
  may: { emails: boolean; names: boolean } | null,
): { status: number; body: unknown };
