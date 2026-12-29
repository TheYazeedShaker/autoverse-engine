export const CATALOGUE_READS: readonly string[];
export function answerCatalogue(
  mode: "normal" | "empty" | "down" | "missing" | "slow",
  name: string,
  args: { p_model_id?: string },
  role: string | null,
): { status: number; body: unknown };
export function importFake(): {
  reset(): void;
  answer(kind: string): void;
  handles(name: string): boolean;
  rpc(
    name: string,
    args: Record<string, unknown>,
    role: string | null,
  ): { status: number; body: unknown };
};
