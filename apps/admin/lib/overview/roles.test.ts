import { describe, expect, it } from "vitest";
import { PLATFORM_ROLES, STAFF_AREAS } from "../auth/roles";
import { shownOf, VIEWS } from "./roles";

describe("what each role's Overview has", () => {
  it("is something for every role, and none of the design's four gets another's figures", () => {
    for (const role of PLATFORM_ROLES)
      expect(VIEWS[role].parts.length + VIEWS[role].figures.length).toBeGreaterThan(0);
    expect(VIEWS.superadmin.figures).toEqual(["leads", "clients", "invoiced", "costs"]);
    expect(VIEWS.sales.figures).toEqual(["leads", "clients", "mostUsed"]);
    expect(VIEWS.marketing.figures).toEqual(["brochureVisits", "mostUsed", "leads"]);
    expect(VIEWS.finance.parts).toEqual(["clients", "ahead"]);
    expect(VIEWS.tech.parts).toEqual(["products", "changes"]);
  });
  it("has money for no role that doesn't read finance", () => {
    for (const role of PLATFORM_ROLES.filter(
      (r) => r !== "superadmin" && r !== "finance" && r !== "advisor",
    ))
      expect(VIEWS[role].figures.filter((f) => f === "invoiced" || f === "costs")).toEqual([]);
  });
  it("shows only what the person's own areas have, whatever the role chose", () => {
    const { figures, parts } = VIEWS.superadmin;
    expect(shownOf(figures, new Set())).toEqual([]);
    expect(shownOf(parts, new Set(["clients"]))).toEqual(["clients", "ahead"]);
    expect(shownOf(figures, new Set(STAFF_AREAS))).toEqual(figures);
  });
});
