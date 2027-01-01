// A brochure published, put back and taken down (supabase/migrations/20261231500000_brochure_publish.sql). The writes
// are in database.types.ts, with admin-mutate's others. For staff whose role reads the brochures area, at aal2; only
// the owner and operations change.

/** Longest texts, as the database checks them. */
export const AGREEMENT_LENGTHS = { agreed_by: 120, kept_at: 500 } as const;

/**
 * none: never published from an admin. earlier_page: taken down, so the brochure site's own page shows again, if it has
 * one. offline: no page at all.
 */
export type BrochurePageState = "none" | "published" | "earlier_page" | "offline";
export type BrochureAction = "publish" | "put_back" | "earlier_page" | "offline";

export interface BrochureStep {
  action: BrochureAction;
  at: string;
  by: string | null;
  /** What can be put back; null for a page taken down. */
  version: number | null;
  /** For a version that was put back: when it was first published. */
  from_at: string | null;
  /** The version that shows now. */
  current: boolean;
}

export interface BrochurePage {
  page: {
    state: BrochurePageState;
    published_at: string | null;
    taken_down_at: string | null;
    design: string | null;
    /** The brand in the page's address. */
    page_brand: string | null;
    /** Goes back with every change; null while nothing was published or taken down. */
    updated_at: string | null;
  };
  can_publish: boolean;
  /** Nobody has said yet that the client agreed, for this brand and market. */
  needs_agreement: boolean;
  /** The last one; only the owner and operations get it. */
  agreement: { agreed_by: string; agreed_on: string; kept_at: string } | null;
  /** A publish the configurator server hasn't finished, for five minutes at most. */
  under_way: { id: string; action: BrochureAction; asked_at: string; by: string | null } | null;
  /** Newest first, 50 at most. */
  history: BrochureStep[];
}

export interface BrochureOffline {
  brand_key: string;
  market_code: string;
  page_brand: string | null;
  page_model: string;
}

export interface BrochurePublishReadFunctions {
  admin_brochure: {
    Args: { p_brand_id: string; p_market: string; p_model_id: string };
    Returns: BrochurePage;
  };
  admin_brochures_offline: { Args: Record<string, never>; Returns: BrochureOffline[] };
}
