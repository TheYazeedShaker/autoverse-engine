export const VIEW_READS: readonly string[];
export function answerViewRead(
  mode: "normal" | "empty" | "down" | "missing",
  name: string,
  args: { p_model?: string },
  reads: (area: string) => boolean,
): { status: number; body: unknown };
