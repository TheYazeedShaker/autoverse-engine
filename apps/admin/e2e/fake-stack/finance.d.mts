export const FINANCE_READS: readonly string[];
export function answerFinance(
  mode: "normal" | "empty" | "down" | "missing" | "slow" | "no-exceptions" | "no-rates",
  name: string,
  args: { p_limit?: number; p_offset?: number },
  allowed: boolean,
): { status: number; body: unknown };
