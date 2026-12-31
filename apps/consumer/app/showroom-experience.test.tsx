// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ModelFacts } from "../lib/showroom/range";
import { ShowroomExperience } from "./showroom-experience";
import { TechnicalDataButton } from "./spec-drawer-trigger";
import { CompareCheckbox } from "./compare-controls";
import { LeadContext } from "./lead-capture";

// The shared shell: the dock shows only the models the filters leave visible, in their order, and
// disappears below 2; the hero and the dock share one active model.

beforeAll(async () => {
  // jsdom has no layout observers or media queries (Embla and motion need them to mount).
  class Inert {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }
  const g = globalThis as Record<string, unknown>;
  g.ResizeObserver ??= Inert;
  g.IntersectionObserver ??= Inert;
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  Element.prototype.scrollIntoView ??= function () {};
  // The drawer and the dock are fetched when needed. Fetched here, so no test waits for a file to load.
  await Promise.all([import("./spec-drawer.lazy"), import("./model-dock.lazy")]);
});
afterEach(cleanup);

const facts = (id: string, fuel: string, powerHp: number): ModelFacts => ({
  id,
  names: { en: id, ar: id },
  body: "suv",
  fuel,
  drives: ["awd"],
  seats: ["5"],
  powerHp,
  accelS: 6,
});
const MODELS = [facts("Zeta", "ev", 500), facts("Alpha", "petrol", 200), facts("Mid", "ev", 350)];

function shell(comingSoon: string[] = []) {
  return (
    <ShowroomExperience
      comingSoon={comingSoon}
      lang="en"
      locale="ar-EG"
      numberingSystem="latn"
      hero={MODELS.map((m) => ({
        id: m.id,
        name: m.id,
        trims: [
          {
            id: `${m.id}-t`,
            label: "Base",
            image: null,
            stats: { powerHp: m.powerHp, topSpeedKph: 200, accelS: 6 },
          },
        ],
      }))}
      dock={MODELS.map((m) => ({ id: m.id, name: m.id, slug: m.id.toLowerCase() }))}
      compareBase="/compare"
      compare={Object.fromEntries(
        MODELS.map((m) => [`${m.id}-t`, { name: `${m.id} Base`, thumbnail: null }]),
      )}
      drawers={Object.fromEntries(
        MODELS.map((m) => [
          `${m.id}-t`,
          {
            image: null,
            content: {
              eyebrow: "2026 · Demo Motors",
              modelName: m.id,
              trimName: "Base",
              price: "Price on request",
              pending: "Data will be added once provided by Demo Motors.",
              tabs: [
                {
                  key: "tech",
                  label: "Technical data",
                  groups: [
                    {
                      label: "Performance",
                      note: null,
                      rows: [{ k: "Power", v: `${m.powerHp} hp` }],
                    },
                  ],
                },
              ],
            },
          },
        ]),
      )}
      range={{
        facets: [
          {
            key: "fuel",
            options: [
              { value: "ev", label: { en: "EV", ar: "EV" }, count: 2 },
              { value: "petrol", label: { en: "Petrol", ar: "Petrol" }, count: 1 },
            ],
          },
        ],
        header: <h1 id="range-title">The Range</h1>,
        sections: MODELS.map((m) => ({
          facts: m,
          node: (
            <section aria-label={m.id}>
              {m.id}
              <TechnicalDataButton
                trimId={`${m.id}-t`}
                label={`Technical data ${m.id}`}
                dir="ltr"
              />
              <CompareCheckbox
                trimId={`${m.id}-t`}
                label={`Compare ${m.id}`}
                limitNote="Two trims are compared at a time."
              />
            </section>
          ),
        })),
      }}
    />
  );
}

// The dock is rendered (inert until the hero is scrolled past); query it by its container.
const dockLinks = () => {
  const nav = document.querySelector('nav[aria-label="Models"]');
  return nav ? [...nav.querySelectorAll("a")].map((a) => a.textContent) : null;
};
/** The dock is fetched once the page is idle (it only shows past the hero). */
const dockHere = () => waitFor(() => expect(dockLinks()).toEqual(["Zeta", "Alpha", "Mid"]));
const sidebar = () => within(screen.getByRole("complementary", { name: "Filters" }));

describe("ShowroomExperience", () => {
  it("the dock lists every model at first, linked to its section", async () => {
    render(shell());
    await dockHere();
    expect(document.querySelector('nav[aria-label="Models"] a')?.getAttribute("href")).toBe(
      "#zeta",
    );
  });

  it("the dock shows only the visible models, in their order", async () => {
    render(shell());
    await dockHere();
    await userEvent.click(sidebar().getByRole("button", { name: /^EV/ }));
    expect(dockLinks()).toEqual(["Zeta", "Mid"]);
    await userEvent.selectOptions(sidebar().getByRole("combobox", { name: "Sort by" }), "name");
    expect(dockLinks()).toEqual(["Mid", "Zeta"]);
  });

  it("the dock disappears below 2 visible models", async () => {
    render(shell());
    await dockHere();
    await userEvent.click(sidebar().getByRole("button", { name: /^Petrol/ }));
    expect(dockLinks()).toBeNull();
  });

  it("a dock pick makes that model the hero's active one", async () => {
    render(shell());
    await dockHere();
    const nav = document.querySelector('nav[aria-label="Models"]')!;
    await userEvent.click(within(nav as HTMLElement).getByRole("link", { name: "Mid" }));
    const hero = screen.getByRole("region", { name: "Models" });
    const current = within(hero)
      .getAllByRole("button")
      .find((b) => b.getAttribute("aria-current") === "true");
    expect(current?.textContent).toBe("Mid");
  });
});

describe("ShowroomExperience: the spec drawer", () => {
  it("a card's Technical data opens the drawer for THAT trim; closing returns focus", async () => {
    render(shell());
    const trigger = screen.getByRole("button", { name: /Technical data Mid/ });
    await userEvent.click(trigger);
    const dialog = await screen.findByRole("dialog", { name: "Model details" });
    expect(within(dialog).getByRole("heading", { name: "Mid" })).toBeTruthy();
    expect(within(dialog).getByText("350 hp")).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    // The drawer stays mounted until its exit motion ends (slice 8).
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });

  it("asks for a test drive, or for interest while the car isn't on sale yet", async () => {
    const open = vi.fn();
    render(
      <LeadContext.Provider value={{ open, preload: () => {} }}>
        {shell(["Zeta", "Mid"])}
      </LeadContext.Provider>,
    );
    // The hero, on Zeta (coming soon): it says so, and the request is for interest.
    expect(screen.getByText("Coming soon")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Book a Test Drive" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Register your interest" }));
    expect(open).toHaveBeenLastCalledWith(
      { type: "interest", modelId: "Zeta" },
      expect.any(HTMLElement),
    );
    for (const [model, label, type] of [
      ["Mid", "Register your interest", "interest"],
      ["Alpha", "Book a Test Drive", "test_drive"],
    ] as const) {
      await userEvent.click(screen.getByRole("button", { name: `Technical data ${model}` }));
      const dialog = await screen.findByRole("dialog", { name: "Model details" });
      // Nothing to configure before it is on sale.
      expect(within(dialog).queryByRole("button", { name: "Configure" }) === null).toBe(
        type === "interest",
      );
      await userEvent.click(within(dialog).getByRole("button", { name: label }));
      expect(open).toHaveBeenLastCalledWith(
        { type, modelId: model, trimId: `${model}-t` },
        expect.any(HTMLElement),
      );
      await userEvent.click(within(dialog).getByRole("button", { name: "Close" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    }
  });
});

describe("ShowroomExperience: compare", () => {
  it("a pair: Compare links at exactly 2, a third pick is refused, Remove unpicks the card", async () => {
    render(shell());
    expect(screen.queryByRole("region", { name: "Comparison" })).toBeNull();
    await userEvent.click(screen.getByRole("checkbox", { name: "Compare Zeta" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Compare Mid" }));
    const tray = screen.getByRole("region", { name: "Comparison" });
    expect(within(tray).getByText("Zeta Base")).toBeTruthy();
    expect(within(tray).getByRole("link", { name: "Compare 2" }).getAttribute("href")).toBe(
      "/compare?trims=Zeta-t,Mid-t",
    );
    await userEvent.click(screen.getByRole("checkbox", { name: "Compare Alpha" }));
    // A third pick is refused: the pair is the limit (aria-disabled, so it stays focusable).
    const third = screen.getByRole("checkbox", { name: "Compare Alpha" }) as HTMLInputElement;
    expect(third.checked).toBe(false);
    expect(third.getAttribute("aria-disabled")).toBe("true");
    expect(within(tray).queryByText("Alpha Base")).toBeNull();
    await userEvent.click(within(tray).getByRole("button", { name: "Remove Zeta Base" }));
    expect(
      (screen.getByRole("checkbox", { name: "Compare Zeta" }) as HTMLInputElement).checked,
    ).toBe(false);
  });
});
