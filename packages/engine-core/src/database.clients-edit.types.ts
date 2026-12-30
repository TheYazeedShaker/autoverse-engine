// What a client's forms start from (supabase/migrations/20261231380000_clients_edit.sql). The writes are in
// database.types.ts, with admin-mutate's others.

import type { ClientRole, ClientStanding } from "./database.types";

/** Longest texts, as the database checks them. */
export const CLIENT_LENGTHS = {
  name: 160,
  name_ar: 160,
  country: 60,
  billing_email: 200,
  notes: 2000,
  contact_name: 160,
  contact_email: 200,
} as const;

/** Why a client can't be archived now: it is ours, a contract runs, or people can open the AI Studio. */
export type ArchiveWaitsFor = "ours" | "contract" | "people";

export interface ClientPerson {
  user_id: string;
  name: string;
  email: string | null;
  role: ClientRole;
  status: "invited" | "active";
  invited_at: string;
  joined_at: string | null;
  last_sign_in_at: string | null;
}

export interface ClientBrandToEdit {
  brand_id: string;
  market: string | null;
  /** The cars the AI Studio opens for the client through this brand now. */
  studio_cars: number;
  /** The client's cars were chosen one by one: they stay open when the brand is taken off. */
  picked: boolean;
  contact: {
    contact_name: string | null;
    contact_email: string | null;
    notes: string | null;
    /** The notes hold an amount this person may not see, so they can't change them. */
    notes_withheld: boolean;
    /** null: nothing was ever saved. */
    updated_at: string | null;
  };
}

export interface ClientToEdit {
  client: {
    id: string;
    name: string;
    name_ar: string | null;
    kind: "client" | "internal";
    country: string | null;
    currency: "USD" | "EGP";
    billing_email: string | null;
    notes: string | null;
    notes_withheld: boolean;
    status: ClientStanding;
    updated_at: string;
  };
  /** There has been a contract, so the currency stays. */
  currency_fixed: boolean;
  archived: boolean;
  contract_running: boolean;
  archive_waits_for: ArchiveWaitsFor[];
  brands: ClientBrandToEdit[];
  /** The configurator's brands that no client has. */
  free_brands: string[];
  people: ClientPerson[];
  /** allowed is null for no limit. */
  seats: { allowed: number | null; used: number; active: number; invited: number; legacy: boolean };
}

export interface ClientEditReadFunctions {
  admin_client_to_edit: { Args: { p_org_id: string }; Returns: ClientToEdit };
}
