import { describe, expect, it } from "vitest";
import sql from "../../../supabase/migrations/20261231160000_brochures_read.sql?raw";
import type { BrochureRow } from "./database.brochures-read.types";

const COLUMNS: Record<keyof BrochureRow, string> = {
  model_id: "uuid",
  market_code: "text",
  brand_key: "text",
  model_key: "text",
  state: "text",
  published_at: "timestamptz",
  changed_since: "boolean",
  page_brand: "text",
  page_model: "text",
  design: "text",
  missing: "text[]",
  sections_without_headline: "integer",
  photo_count: "integer",
  figures_confirmed: "integer",
  figures_waiting: "integer",
};

describe("the brochures read's types", () => {
  it("name the one function the migration creates, and its columns in order", () => {
    const created = [...sql.matchAll(/create or replace function ([\w.]+)\(([^)]*)\)/g)];
    expect(created.map(([, name, args]) => [name, args])).toEqual([
      ["public.admin_brochures", "p_model_id uuid default null"],
    ]);
    const table = sql.slice(
      sql.indexOf("returns table (") + 15,
      sql.indexOf("\n)\nlanguage plpgsql"),
    );
    const columns = table
      .split("\n")
      .map((line) => line.replace(/--.*/, "").replace(/,\s*$/, "").trim())
      .filter(Boolean)
      .map((line) => line.split(/\s+/));
    expect(columns).toEqual(Object.entries(COLUMNS));
  });
});
