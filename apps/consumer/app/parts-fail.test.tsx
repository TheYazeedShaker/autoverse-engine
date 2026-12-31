// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Each of the page's four parts when its file can't be fetched: the page stays, whatever was pressed says
// so and works on the next try, and the dock just stays away. How often and how it is retried and
// reported: on-demand.test.tsx.
const down = vi.hoisted(() => ({ form: 0, drawer: 0, sheet: 0, dock: 0 }));
const orFail = <T,>(which: keyof typeof down, real: () => Promise<T>) => {
  if (down[which] > 0) {
    down[which] -= 1;
    throw new Error("Failed to load chunk");
  }
  return real();
};
// The real files, behind a fetch that fails as often as `down` says.
vi.mock("./on-demand", async (original) => {
  const real = await original<typeof import("./on-demand")>();
  const names = {
    lead_form: "form",
    spec_drawer: "drawer",
    filter_sheet: "sheet",
    model_dock: "dock",
  } as const;
  return {
    ...real,
    part: ((name, fetchIt) =>
      real.part(name, async () => orFail(names[name], fetchIt))) as typeof real.part,
  };
});
vi.mock("@sentry/nextjs", () => ({ init: vi.fn(), captureMessage: vi.fn() }));

const { LeadButton, LeadCapture } = await import("./lead-capture");
const { ShowroomExperience } = await import("./showroom-experience");
const { TechnicalDataButton } = await import("./spec-drawer-trigger");

// Idle never comes, so nothing is fetched ahead: every press is the first.
beforeEach(() => {
  vi.stubGlobal("requestIdleCallback", () => 1);
  vi.stubGlobal("cancelIdleCallback", () => undefined);
});
beforeAll(async () => {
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
    matches: query.includes("reduced-motion"),
    media: query,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  })) as unknown as typeof window.matchMedia;
  Element.prototype.scrollIntoView ??= function () {};
  await Promise.all([
    import("./lead-form"),
    import("./spec-drawer.lazy"),
    import("./filter-sheet.lazy"),
    import("./model-dock.lazy"),
  ]);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Object.assign(down, { form: 0, drawer: 0, sheet: 0, dock: 0 });
});

const IDS = ["Zeta", "Mid"];
function Showroom() {
  return (
    <main>
      <ShowroomExperience
        comingSoon={[]}
        lang="en"
        locale="ar-EG"
        numberingSystem="latn"
        hero={IDS.map((id) => ({
          id,
          name: id,
          trims: [
            {
              id: `${id}-t`,
              label: "Base",
              image: null,
              stats: { powerHp: 300, topSpeedKph: 200, accelS: 6 },
            },
          ],
        }))}
        dock={IDS.map((id) => ({ id, name: id, slug: id.toLowerCase() }))}
        compareBase={null}
        compare={{}}
        drawers={Object.fromEntries(
          IDS.map((id) => [
            `${id}-t`,
            {
              content: {
                eyebrow: "2026",
                modelName: id,
                trimName: "Base",
                price: "Price on request",
                tabs: [],
                pending: "None yet.",
              },
              image: null,
            },
          ]),
        )}
        range={{
          facets: [],
          header: <h1>The Range</h1>,
          sections: IDS.map((id) => ({
            facts: {
              id,
              names: { en: id, ar: id },
              body: "suv",
              fuel: "ev",
              drives: ["awd"],
              seats: ["5"],
              powerHp: 300,
              accelS: 6,
            },
            node: (
              <TechnicalDataButton trimId={`${id}-t`} label={`Technical data ${id}`} dir="ltr" />
            ),
          })),
        }}
      />
    </main>
  );
}
const pageStays = () => expect(screen.getByRole("heading", { name: "The Range" })).toBeTruthy();
const again = () => userEvent.click(screen.getByRole("button", { name: "Try again" }));

describe("a part whose file can't be fetched", () => {
  it("the lead form: the page stays, WhatsApp is offered, and it opens on the next try", async () => {
    down.form = 9;
    render(
      <LeadCapture
        comingSoon={[]}
        lang="en"
        interestOptions={[]}
        trimModel={[]}
        modelNames={{}}
        config={{
          captureUrl: "https://project.supabase.example/functions/v1/capture-lead",
          captureKey: "pk_" + "A".repeat(32),
          marketCode: "EG",
          siteKey: "key",
          consentVersion: "eg-v1",
          consentText: "I agree.",
          cities: [],
          whatsappHref: "https://wa.me/201000000000",
          brandName: "Demo Motors",
        }}
      >
        <h1>The Range</h1>
        <LeadButton request={{ type: "test_drive" }} label="Test drive" />
      </LeadCapture>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Test drive" }));
    const notice = within(await screen.findByRole("alert"));
    pageStays();
    expect(notice.getByRole("link", { name: /WhatsApp/ })).toBeTruthy();
    down.form = 0;
    await again();
    expect(await screen.findByRole("dialog", { name: "Demo Motors" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("the spec drawer: the page stays, and the next press of a card opens that card's", async () => {
    down.drawer = 2;
    render(<Showroom />);
    await userEvent.click(screen.getByRole("button", { name: /Technical data Zeta/ }));
    await screen.findByRole("alert");
    pageStays();
    expect(screen.queryByRole("link", { name: /WhatsApp/ })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /Technical data Mid/ }));
    const drawer = within(await screen.findByRole("dialog", { name: "Model details" }));
    expect(drawer.getByRole("heading", { name: "Mid" })).toBeTruthy();
  });

  it("the filter sheet: the page and its pill stay, and it opens on the next try", async () => {
    down.sheet = 9;
    render(<Showroom />);
    await userEvent.click(screen.getByRole("button", { name: "Filters" }));
    await screen.findByRole("alert");
    pageStays();
    expect(screen.getByRole("button", { name: "Filters" })).toBeTruthy();
    down.sheet = 0;
    await again();
    expect(await screen.findByRole("dialog", { name: "Filters" })).toBeTruthy();
  });

  it("the dock: it stays away, without a word", async () => {
    down.dock = 9;
    render(<Showroom />);
    window.dispatchEvent(new Event("scroll"));
    await waitFor(() => expect(down.dock).toBe(7));
    await new Promise((r) => setTimeout(r, 20));
    pageStays();
    expect(document.querySelector('nav[aria-label="Models"]')).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
