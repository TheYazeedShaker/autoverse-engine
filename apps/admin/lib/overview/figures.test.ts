import { describe, expect, it } from "vitest";
import { dateIn } from "./figures";

describe("dates", () => {
  it("is the calendar day in the zone, across midnight, a month's end and summer time", () => {
    const late = new Date("2026-01-31T22:30:00Z");
    expect(dateIn("UTC", late)).toBe("2026-01-31");
    expect(dateIn("Africa/Cairo", late)).toBe("2026-02-01");
    expect(dateIn("Africa/Cairo", late, -7)).toBe("2026-01-25");
    expect(dateIn("Africa/Cairo", new Date("2026-07-01T21:30:00Z"))).toBe("2026-07-02");
  });
});
