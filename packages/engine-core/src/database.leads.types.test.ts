import { LEAD_TYPES, type LeadType as SharedLeadType } from "@autoverse/types";
import { describe, expect, it } from "vitest";
import created from "../../../supabase/migrations/20260922232813_leads_events.sql?raw";
import expanded from "../../../supabase/migrations/20261216180000_leads_expand.sql?raw";
import type { LeadStatus, LeadType } from "./database.types";

// D12 and BACKLOG #17: the lead enums as the migrations make them, the hand-written row types and
// the shared `@autoverse/types` list must agree.

/** The labels of `create type <name> as enum (...)` plus every `add value if not exists '...'`. */
function enumLabels(name: string): string[] {
  const create = created.match(new RegExp(`create type ${name}\\s+as enum \\(([^)]*)\\)`));
  const base = [...(create?.[1] ?? "").matchAll(/'([a-z_]+)'/g)].map((m) => m[1] ?? "");
  const added = [
    ...expanded.matchAll(
      new RegExp(`alter type public\\.${name}\\s+add value if not exists '([a-z_]+)'`, "g"),
    ),
  ].map((m) => m[1] ?? "");
  return [...base, ...added];
}

const STATUSES = [
  "new",
  "contacted",
  "scheduled",
  "qualified",
  "won",
  "lost",
  "closed",
] as const satisfies readonly LeadStatus[];

describe("lead enums (D12, BACKLOG #17)", () => {
  it("lead_type: the migrations, engine-core and @autoverse/types name the same six", () => {
    const sameType: [LeadType] extends [SharedLeadType]
      ? [SharedLeadType] extends [LeadType]
        ? true
        : false
      : false = true;
    expect(sameType).toBe(true);
    expect(enumLabels("lead_type").sort()).toEqual([...LEAD_TYPES].sort());
  });

  it("lead_status: the migrations and engine-core name the same seven", () => {
    type Missing = Exclude<LeadStatus, (typeof STATUSES)[number]>;
    const none: [Missing] extends [never] ? true : false = true;
    expect(none).toBe(true);
    expect(enumLabels("lead_status").sort()).toEqual([...STATUSES].sort());
  });
});
