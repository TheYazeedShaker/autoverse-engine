// What public.admin_brochures returns (supabase/migrations/20261231150000_brochures_read.sql): where each
// car's brochure stands in each market. For staff whose role reads the brochures area, at aal2; every role
// that reads the catalogue does. Refusals are 42501.
//
// It never has a brochure's words, figures or pictures. A brochure the showcase draws from its own files
// isn't "published" here: the showcase's open list has those.

export type BrochureState = "published" | "in_progress" | "taken_down" | "none";
export type BrochurePart = "text" | "photos" | "figures" | "design";

export interface BrochureRow {
  /** Null for a brochure that matches no car in the catalogue. */
  model_id: string | null;
  /** Null when no market is known. */
  market_code: string | null;
  /** Its ids in the current admin's brochure pages; null for a car the configurator doesn't have. */
  brand_key: string | null;
  model_key: string | null;
  state: BrochureState;
  /** When it was published; set for "published" and "taken_down". */
  published_at: string | null;
  /** Published, and the car's content was saved after that. */
  changed_since: boolean;
  /** Its public address is /brands/<page_brand>/<page_model>; the brand is null when nothing says it yet. */
  page_brand: string | null;
  page_model: string | null;
  design: string | null;
  /** From the rows alone: an empty list doesn't mean ready to publish. */
  missing: BrochurePart[];
  sections_without_headline: number;
  photo_count: number;
  figures_confirmed: number;
  figures_waiting: number;
}

export interface BrochuresReadFunctions {
  /** One row per car and market; with p_model_id, that car's. An unknown car gives no rows. */
  admin_brochures: { Args: { p_model_id?: string }; Returns: BrochureRow[] };
}
