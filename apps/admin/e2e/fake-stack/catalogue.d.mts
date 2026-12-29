export const CATALOGUE_READS: readonly string[];
export const CARS_ELSEWHERE: Record<string, Record<string, unknown>[]>;
export const CLIENT_OF_CARS: string[];
export function answerCatalogue(
  mode: "normal" | "empty" | "down" | "missing" | "slow",
  name: string,
  args: { p_model_id?: string },
  role: string | null,
): { status: number; body: unknown };
