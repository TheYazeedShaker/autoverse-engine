export const OPEN_LIST: {
  list: 1;
  brochures: { brand: string; model: string; market: string; address: string }[];
};
export function answerBrochures(
  mode: "normal" | "empty" | "down" | "missing" | "slow",
  args: { p_model_id?: string },
  allowed: boolean,
): { status: number; body: unknown };
