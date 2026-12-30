// What the Export button is asked for: exactly what the list shows, or why not.
import { describe, expect, it, vi } from "vitest";
import { downloadOf, EXPORT_MAX } from "./load";
import type { LeadRow } from "./rows";

vi.mock("server-only", () => ({}));

const asked = { market: "QX", type: null, status: null, from: "2026-12-01", to: "2026-12-30" };
const row = (olderId: string | null) =>
  ({ key: olderId ?? "new", older: olderId !== null, olderId }) as LeadRow;
const of = (more: Partial<Parameters<typeof downloadOf>[0]> = {}) =>
  downloadOf({
    found: [row(null), row("7"), row("9")],
    fresh: { asked, total: 1, people: 1 },
    narrowed: false,
    olderOpen: true,
    ...more,
  });

describe("an export", () => {
  it("covers both lists: the new by their filters, the older by their numbers", () => {
    expect(of()).toEqual({
      request: { fresh: asked, older: [7, 9] },
      leads: 3,
      older: 2,
      people: 3,
      tooMany: false,
      olderLeftOut: false,
    });
  });

  it("follows a brand or a car for the older ones, and says that it can't for new ones", () => {
    expect(of({ narrowed: true })).toBe("narrowed");
    // The new leads' count is of every brand: it isn't in this list.
    expect(of({ narrowed: true, found: [row("7")] })).toMatchObject({
      request: { fresh: null, older: [7] },
      leads: 1,
    });
  });

  it("leaves the older ones out while they can only be read", () => {
    expect(of({ olderOpen: false })).toMatchObject({ leads: 1, older: 0, olderLeftOut: true });
    expect(of({ found: [], fresh: { asked, total: 0, people: 0 } })).toMatchObject({ leads: 0 });
  });

  it("is too much past what one file holds", () => {
    const many = Array.from({ length: EXPORT_MAX + 1 }, (_, i) => row(String(i + 1)));
    expect(of({ found: many })).toMatchObject({ tooMany: true });
    expect(of({ fresh: { asked, total: EXPORT_MAX + 1, people: 1 } })).toMatchObject({
      tooMany: true,
    });
  });
});
