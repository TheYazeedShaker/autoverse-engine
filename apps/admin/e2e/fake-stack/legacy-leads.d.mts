export interface StoredLegacyLead {
  id: number;
  at: string;
  brand_id: string;
  name: string;
  phone: string;
  email: string | null;
  notes: string | null;
}
export function legacyLeads(now?: number): StoredLegacyLead[];
export function adminLegacyLeads(
  rows: StoredLegacyLead[],
  args: Record<string, unknown>,
): { status: number; body: unknown };
