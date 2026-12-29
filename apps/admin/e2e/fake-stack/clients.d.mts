export const CLIENT_IDS: Record<
  "yearly" | "openTrial" | "openTrialDated" | "trial" | "left" | "late" | "nothing" | "ours",
  string
>;
export function adminClients(role: string): Record<string, unknown>[];
export function adminClient(role: string, id: string): Record<string, unknown> | null;
