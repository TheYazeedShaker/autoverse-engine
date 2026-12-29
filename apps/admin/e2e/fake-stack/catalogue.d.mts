/** The first figure car: brand fxa, model alpha-01, market QX. */
export const FIGURE_CAR_ID: string;
export const CATALOGUE_READS: readonly string[];
export function answerCatalogue(
  mode: "normal" | "empty" | "down" | "missing" | "slow" | "figures",
  name: string,
  args: { p_model_id?: string },
  role: string | null,
): { status: number; body: unknown };
