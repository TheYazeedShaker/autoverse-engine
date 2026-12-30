// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { CatalogueCar, Side } from "./groups";
import { protectedOf, withPictures, type Pictures } from "./pictures";
import { Protection, ProtectedCard } from "./pictures-parts";

afterEach(cleanup);

const side = (key: string, market: string) =>
  ({ key, markets: [market], marketName: market }) as Partial<Side> as Side;
const car = (id: string, sides: Side[], needs: CatalogueCar["needs"] = []) =>
  ({ id, sides, needs }) as unknown as CatalogueCar;
const done = {
  protected: true,
  reason: null,
  needsRetry: false,
  keyVersion: 2,
  keyMadeAt: "2026-11-29T10:00:00.000Z",
  picturesAt: "2026-11-30T10:00:00.000Z",
};
const failed = {
  ...done,
  protected: false,
  reason: "failed" as const,
  keyMadeAt: null,
  picturesAt: null,
};
const [QX, QY, GONE] = [side("a/1", "QX"), side("b/1", "QY"), side("a/9", "QX")];
const known = (change: string | null = null): Pictures => ({
  kind: "ok",
  sides: { "a/1": done, "b/1": failed },
  keyDates: true,
  change,
});

describe("the cars, once the pictures are known", () => {
  const cars = [car("two", [QX, QY], ["price", "broken"]), car("one", [QX]), car("gone", [GONE])];

  it("marks a car with a market that isn't protected, and never one nobody can speak for", () => {
    expect(withPictures(cars, known()).map((c) => [c.needs, c.unprotected])).toEqual([
      [["price", "broken", "unprotected"], ["QY"]],
      [[], undefined],
      [[], undefined],
    ]);
  });

  it("changes nothing while asking, or when the server can't be asked", () => {
    expect(withPictures(cars, null)).toEqual(cars);
    expect(withPictures(cars, { kind: "failed" })).toEqual(cars);
  });

  it("counts configurators, and what isn't known apart", () => {
    expect(protectedOf([QX, QY, GONE], known())).toEqual({ done: 1, undone: 1, unknown: 1 });
    expect(protectedOf([GONE], known())).toBeNull();
    expect(protectedOf([QX], { kind: "not_known" })).toBeNull();
  });
});

describe("a car's protection", () => {
  it("says it is checking, then each market's state, reason, key version and dates", async () => {
    let answer: (p: Pictures) => void = () => {};
    const later = new Promise<Pictures>((resolve) => (answer = resolve));
    render(<Protection sides={[QX, QY]} later={later} />);
    expect(screen.getAllByText("Checking…")).toHaveLength(2);
    await act(async () => answer(known("https://configurator.example.test/admin/protection")));
    const [first, second] = screen.getAllByRole("listitem");
    expect(first?.textContent).toMatch(/QXProtected.*Key version2.*29 Nov 2026.*30 Nov 2026/);
    expect(second?.textContent).toMatch(/QYNot protectedThe last try failed/);
    expect(screen.getByRole("link", { name: /^Protect a car\./ })).toBeDefined();
  });

  it("says not known when the server is away, and is absent for who may not see it", async () => {
    const { container, rerender } = render(
      <Protection sides={[QX]} later={Promise.resolve<Pictures>({ kind: "failed" })} />,
    );
    await act(async () => {});
    expect(within(container).getByText("Not known")).toBeDefined();
    expect(within(container).queryByText("Not protected")).toBeNull();
    rerender(<Protection sides={[QX]} later={null} />);
    expect(container.textContent).toBe("");
  });

  it("a brand's figure is n of m", async () => {
    const later = Promise.resolve(known());
    const { container } = render(<ProtectedCard sides={[QX, QY]} later={later} />);
    await act(async () => {});
    expect(container.textContent).toContain("1 of 2");
    expect(container.textContent).toContain("1 not protected");
  });
});
