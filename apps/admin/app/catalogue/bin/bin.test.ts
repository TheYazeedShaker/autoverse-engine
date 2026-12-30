// The recycle bin's requests are admin-mutate's own, and a line says what the row does.
import { expect, it } from "vitest";
import { prepare, type ActionName } from "../../../../../services/admin-mutate/registry";
import { BinRequest, BinRows, type BinRow } from "./contract";
import { binLines } from "./view";

const ID = "00000000-0000-4000-8000-000000000001";
const row = (over: Partial<BinRow> = {}): BinRow => ({
  id: ID,
  brand_id: "b1",
  slug: "alpha",
  label: "Alpha",
  deleted_at: "2026-12-30T22:30:00+00:00",
  archived_at: null,
  purge_after: "2027-01-29T22:30:00+00:00",
  ...over,
});

it("asks only for what admin-mutate takes", () => {
  for (const action of ["soft_delete", "restore"])
    for (const entity of ["brand", "model"]) {
      const request = { action, input: { entity, id: ID } };
      expect(BinRequest.safeParse(request).success).toBe(true);
      expect(prepare(action as ActionName, request.input, "input").ok).toBe(true);
    }
  for (const input of [
    { entity: "trim", id: ID },
    { entity: "model", id: "1" },
    { entity: "model" },
  ])
    expect(BinRequest.safeParse({ action: "soft_delete", input }).success).toBe(false);
});

it("takes the database's row, and says its days in Cairo", () => {
  expect(BinRows.safeParse([{ ...row(), entity: "model", deleted_by: null }]).success).toBe(true);
  expect(binLines("model", [row()])[0]).toMatchObject({
    about: "Deleted 31 Dec 2026, 00:30 · Kept at least until 30 Jan 2027",
    waits: null,
  });
  expect(binLines("model", [row({ archived_at: "x", purge_after: null })])[0]?.about).toContain(
    "Kept for good",
  );
});

it("a car whose brand is deleted too waits for the brand", () => {
  const brand = row({ id: "b1", label: "Fixture" });
  expect(binLines("model", [row()], [brand])[0]?.waits).toContain("Fixture");
  expect(binLines("brand", [brand], [brand])[0]?.waits).toBeNull();
});
