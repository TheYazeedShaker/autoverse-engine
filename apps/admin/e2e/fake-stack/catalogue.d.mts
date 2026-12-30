/** The first figure car: brand fxa, model alpha-01, market QX. */
export const FIGURE_CAR_ID: string;
export const CATALOGUE_READS: readonly string[];
export const CARS_ELSEWHERE: Record<string, Record<string, unknown>[]>;
export const CLIENT_OF_CARS: string[];
export function answerCatalogue(
  mode:
    | "normal"
    | "empty"
    | "down"
    | "missing"
    | "slow"
    | "figures"
    | "before-sides"
    | "shared"
    | "figures-shared",
  name: string,
  args: { p_model_id?: string },
  role: string | null,
): { status: number; body: unknown };
