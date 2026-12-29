export const CATALOGUE_READS: readonly string[];
export function answerCatalogue(
  mode: "normal" | "empty" | "down" | "missing" | "slow",
  name: string,
  args: { p_model_id?: string },
  role: string | null,
): { status: number; body: unknown };
