export interface StoredLead {
  id: string;
  created_at: string;
  full_name: string;
  phone: string;
  email: string | null;
  market_code: string;
  type: string;
  status: string;
}
export function newLeads(now?: number): StoredLead[];
