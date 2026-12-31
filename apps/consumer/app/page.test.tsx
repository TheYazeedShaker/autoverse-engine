import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COMPACT_VIEW_SCRIPT } from "../lib/showroom/compact-script";
import { demoCatalog } from "../lib/showroom/fixtures/demo-catalog";
import type { LeadCaptureProps } from "./lead-capture";

// The page's wiring: outcome → 404 / error / render, the flag it asks for, the trace id it tags.

const state = vi.hoisted(() => ({
  host: "demo.example.test" as string | null,
  flag: vi.fn(async (..._args: unknown[]) => true),
  source: null as null | { load: (s: string) => Promise<unknown> },
  setTag: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers(
      Object.fromEntries(
        [
          ["host", state.host],
          ["x-vercel-id", "fra1::trace-1"],
        ].filter(([, v]) => v !== null) as [string, string][],
      ),
    ),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("@sentry/nextjs", () => ({ getIsolationScope: () => ({ setTag: state.setTag }) }));
vi.mock("../lib/flags", () => ({
  FLAGS: {
    pageShowroom: "page_showroom",
    pageCompare: "page_compare",
    showroomLeadCapture: "showroom_lead_capture",
    showroomFooter: "showroom_footer",
    showroomCompactView: "showroom_compact_view",
  },
  isFlagEnabled: (...args: unknown[]) => state.flag(...args),
}));
// The image helper's host checks and loader only work inside Next: passing the props through keeps the
// URL visible. Photo's own test (photo.test.tsx) covers the real one.
vi.mock("next/dist/shared/lib/get-img-props", () => ({
  getImgProps: ({
    src,
    alt,
    fetchPriority,
    loading,
  }: {
    src: string;
    alt: string;
    fetchPriority?: "high" | "low" | "auto";
    loading?: "eager" | "lazy";
  }) => ({ props: { src, alt, fetchPriority, loading } }),
}));
vi.mock("../lib/showroom/source", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/showroom/source")>()),
  configuredCatalogSource: async () => state.source,
}));

const { default: Page } = await import("./page");

describe("showroom page", () => {
  beforeEach(() => {
    vi.stubEnv("CONSUMER_ROOT_DOMAIN", "example.test");
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    state.host = "demo.example.test";
    state.flag.mockClear();
    state.flag.mockImplementation(async () => true);
    state.source = { load: async (s) => (s === "demo" ? demoCatalog() : null) };
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("renders the range: a section per model, a card per trim, prices, the brand theme", async () => {
    const html = renderToStaticMarkup(await Page());
    expect(html).toContain("Demo Motors · Model Range");
    expect(html).toContain('id="demo-suv"');
    expect(html).toContain('id="demo-ev"');
    expect(html.match(/<article/g)).toHaveLength(3);
    expect(html).toContain("Demo SUV Sport");
    expect(html).toMatch(/From EGP\s?3,900,000/);
    expect(html).toContain("Price on request");
    expect(html).not.toContain("From Price on request");
    expect(html).toContain("--av-accent:");
  });

  it("shows real images from ASSET_BASE_URL, and the placeholder where a trim has none", async () => {
    vi.stubEnv("ASSET_BASE_URL", "https://cdn.example.test/public/showroom-public/");
    const html = renderToStaticMarkup(await Page());
    expect(html).toContain(
      'src="https://cdn.example.test/public/showroom-public/demo/a1/b1-side.png"',
    );
    expect(html).toContain('alt="Demo SUV Base, side view"');
    // The EV's only trim has a side image, the SUV Sport falls back to the model's: every card has one.
    const sideFrames = html.split('data-car-frame="side"').slice(1);
    expect(sideFrames.length).toBeGreaterThan(0);
    expect(sideFrames.every((f) => !f.slice(0, 400).includes("data-placeholder"))).toBe(true);
    // The hero: only the SUV Base has a front three-quarter image; the SUV Sport and the EV show the
    // placeholder in the same 16:9 box.
    expect(html.split('data-car-frame="front-34"').length - 1).toBe(3);
    expect(html.match(/data-placeholder/g)).toHaveLength(2);
  });

  it("makes the first hero image the one high-priority fetch", async () => {
    vi.stubEnv("ASSET_BASE_URL", "https://cdn.example.test/public/showroom-public/");
    const html = renderToStaticMarkup(await Page());
    // One <img> is high priority (React also emits a matching <link rel="preload"> for it).
    expect(html.match(/<img[^>]*fetchPriority="high"/gi) ?? []).toHaveLength(1);
    expect(html).toMatch(
      /<img[^>]*fetchpriority="high"[^>]*b1-front-34|<img[^>]*b1-front-34[^>]*fetchpriority="high"/i,
    );
  });

  it("without ASSET_BASE_URL, shows placeholders and logs it once per server instance", async () => {
    vi.stubEnv("ASSET_BASE_URL", "");
    // A fresh module instance, since the warning is logged once per process.
    vi.resetModules();
    const { default: FreshPage } = await import("./page");
    const warn = vi.spyOn(console, "warn");
    const html = renderToStaticMarkup(await FreshPage());
    expect(html).toContain("Image coming soon");
    renderToStaticMarkup(await FreshPage());
    const warnings = warn.mock.calls.filter(([line]) =>
      String(line).includes("showroom_asset_base_missing"),
    );
    expect(warnings).toHaveLength(1);
  });

  it("the dark bar never uses the logo for light surfaces (logo_light)", async () => {
    vi.stubEnv("ASSET_BASE_URL", "https://cdn.example.test/public/showroom-public/");
    const lightOnly = demoCatalog();
    lightOnly.theme!.logo_light_asset_ref = "demo/_brand/logo-light.a1b2c3d4.svg";
    state.source = { load: async () => lightOnly };
    const html = renderToStaticMarkup(await Page());
    const header = html.slice(html.indexOf("<header"), html.indexOf("</header>"));
    expect(header).not.toContain("logo-light");
    expect(header).toContain("Demo Motors"); // the wordmark
  });

  it("shows the logo for dark surfaces (logo_dark) on the dark bar as an <img>; the wordmark otherwise", async () => {
    vi.stubEnv("ASSET_BASE_URL", "https://cdn.example.test/public/showroom-public/");
    const withLogo = demoCatalog();
    withLogo.theme!.logo_dark_asset_ref = "demo/_brand/logo-dark.a1b2c3d4.svg";
    state.source = { load: async () => withLogo };
    const html = renderToStaticMarkup(await Page());
    expect(html).toMatch(
      /<header[^>]*>.*<img src="https:\/\/cdn\.example\.test\/public\/showroom-public\/demo\/_brand\/logo-dark\.a1b2c3d4\.svg" alt="Demo Motors"/s,
    );
    const header = html.slice(html.indexOf("<header"), html.indexOf("</header>"));
    expect(header).not.toContain("<svg"); // never inline: the logo is an <img>
    // Another brand's logo in this theme: dropped, the wordmark shows (and it is logged).
    const foreign = demoCatalog();
    foreign.theme!.logo_dark_asset_ref = "other/_brand/logo-dark.a1b2c3d4.svg";
    state.source = { load: async () => foreign };
    const html2 = renderToStaticMarkup(await Page());
    expect(html2).not.toContain("_brand/logo-dark");
    expect(html2).toMatch(/<header[^>]*>.*Demo Motors/s);
  });

  it("has the TopBar: wordmark, market chip, EN/AR links, and Book a test drive disabled", async () => {
    const html = renderToStaticMarkup(await Page());
    expect(html).toMatch(/<header[^>]*h-\(--av-topbar-height\)/);
    expect(html).toContain("Demo Motors");
    expect(html).toContain("EG · EGP");
    expect(html).toMatch(/<a[^>]*href="\?lang=en"[^>]*aria-current="true"/);
    expect(html).toMatch(/<a[^>]*href="\?lang=ar"/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Book a Test Drive<\/button>/);
  });

  it("renders Arabic, right-to-left, with ?lang=ar", async () => {
    const html = renderToStaticMarkup(
      await Page({ searchParams: Promise.resolve({ lang: "ar" }) }),
    );
    expect(html).toContain('lang="ar" dir="rtl"');
    expect(html).toContain("التشكيلة");
    expect(html).toContain("ديمو إس يو في");
    expect(html).toContain("السعر عند الطلب");
  });

  it("asks page_showroom for the subdomain, with the request's trace id, and tags Sentry", async () => {
    await Page();
    expect(state.flag).toHaveBeenCalledWith(
      "page_showroom",
      "demo",
      undefined,
      undefined,
      "fra1::trace-1",
    );
    expect(state.setTag).toHaveBeenCalledWith("trace_id", "fra1::trace-1");
  });

  it("is a 404 when the flag is off or the host is unknown", async () => {
    state.flag.mockImplementation(async () => false);
    await expect(Page()).rejects.toThrow("NEXT_NOT_FOUND");
    state.flag.mockImplementation(async () => true);
    state.host = "nobody.example.test";
    await expect(Page()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("errors (not 404) when the catalogue can't be read", async () => {
    state.source = { load: async () => Promise.reject(new Error("db down")) };
    await expect(Page()).rejects.toThrow("showroom_unavailable");
  });
});

describe("showroom page: compare (slice 6)", () => {
  beforeEach(() => {
    vi.stubEnv("CONSUMER_ROOT_DOMAIN", "example.test");
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    state.host = "demo.example.test";
    state.source = { load: async (s) => (s === "demo" ? demoCatalog() : null) };
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("puts a Compare checkbox on every card, and asks page_compare for this subdomain", async () => {
    state.flag.mockImplementation(async () => true);
    state.flag.mockClear();
    const html = renderToStaticMarkup(await Page());
    expect(html.match(/type="checkbox"/g)?.length).toBe(3); // one per trim in the fixture
    expect(state.flag).toHaveBeenCalledWith(
      "page_compare",
      "demo",
      undefined,
      undefined,
      expect.any(String),
    );
  });

  it("still renders when page_compare is off (the tray works; Compare stays disabled)", async () => {
    state.flag.mockImplementation(async (flag) => flag === "page_showroom");
    const html = renderToStaticMarkup(await Page());
    expect(html).toContain('type="checkbox"');
  });

  it("renders the intro curtain after its seen-check script (slice 8, spec §5.1)", async () => {
    const html = renderToStaticMarkup(await Page());
    const script = html.indexOf("av-intro-seen");
    const curtain = html.indexOf("data-intro-curtain");
    expect(script).toBeGreaterThan(-1);
    expect(curtain).toBeGreaterThan(script);
    // Decorative: the brand name inside it is hidden from assistive tech.
    expect(html).toMatch(
      new RegExp(
        'data-intro-curtain="true"[^>]*aria-hidden="true"|aria-hidden="true"[^>]*data-intro-curtain',
      ),
    );
  });

  describe("compact view (the showroom plan, step 2b)", () => {
    it("gives the range its pill, and each card a chevron that points at its own two parts", async () => {
      state.flag.mockImplementation(async () => true);
      const html = renderToStaticMarkup(await Page());
      expect(html).toMatch(/aria-pressed="false"[^>]*>.*?Compact view/s);
      const controls = [...html.matchAll(/data-card-toggle="true"[^>]*aria-controls="([^"]+)"/g)];
      expect(controls).toHaveLength(3); // one per trim in the fixture
      const ids = controls.flatMap(([, list]) => list!.split(" "));
      expect(new Set(ids).size).toBe(6);
      for (const id of ids) expect(html).toContain(`id="${id}"`);
      // Every card starts open: the visit's choice is the browser's to know.
      expect(html).toContain('aria-label="Hide details: Demo SUV Sport"');
      expect(html).not.toContain("Show details");
      // The visit's choice is read before the range is parsed, by a script that is always the same.
      expect(html.indexOf(COMPACT_VIEW_SCRIPT)).toBeGreaterThan(-1);
      expect(html.indexOf(COMPACT_VIEW_SCRIPT)).toBeLessThan(html.indexOf("<main"));
    });

    it("flag off: no pill, no chevrons, and nothing else changes on a card", async () => {
      state.flag.mockImplementation(async (flag) => flag !== "showroom_compact_view");
      const html = renderToStaticMarkup(await Page());
      expect(html).not.toContain("Compact view");
      expect(html).not.toContain("data-card-toggle");
      expect(html).not.toContain("av-compact-view");
      expect(html.match(/<article/g)).toHaveLength(3);
    });
  });

  describe("footer (the showroom plan, step 2a)", () => {
    const footerOf = (html: string) =>
      html.slice(html.indexOf("<footer"), html.indexOf("</footer>"));
    const render = async (lang = "en") =>
      renderToStaticMarkup(await Page({ searchParams: Promise.resolve({ lang }) }));

    it("shows the brand-market's own words and links, and a link to each model", async () => {
      const footer = footerOf((await render()).replace(/^.*<\/main>/s, ""));
      expect(footer).toContain("Demo Motors · Egypt");
      expect(footer).toContain("Choose yours. Drive it this week.");
      expect(footer).toContain('href="#demo-suv"');
      expect(footer).toContain('href="tel:19000"');
      expect(footer).toContain('href="https://demo.example/service"');
      expect(footer).toContain('href="/compare?lang=en"');
      // The fixture has no capture key and no WhatsApp number: no call to action, not a dead one.
      expect(footer).not.toContain("<button");
      expect(footer).not.toContain("WhatsApp");
    });

    it("is in Arabic on the Arabic page", async () => {
      const html = await render("ar");
      const footer = footerOf(html.replace(/^.*<\/main>/s, ""));
      expect(footer).toContain("Demo Motors · مصر");
      expect(footer).toContain("اختر سيارتك");
      expect(footer).not.toContain("Choose yours");
      expect(footer).toContain('href="/compare?lang=ar"');
    });

    it("leaves out the compare page while its flag is off", async () => {
      state.flag.mockImplementation(async (flag) => flag !== "page_compare");
      expect(await render()).not.toContain('href="/compare');
    });

    it("flag off: the page ends at the range, as before", async () => {
      state.flag.mockImplementation(async (flag) => flag !== "showroom_footer");
      const html = await render();
      expect(html.replace(/^.*<\/main>/s, "")).toBe("");
      expect(html).not.toContain("Choose yours");
    });
  });

  describe("lead capture (slice 7)", () => {
    const KEY = "pk_" + "A".repeat(32);
    const withKey = () => ({ ...demoCatalog(), capture_key: KEY });
    const leadEnv = () => {
      vi.stubEnv("SUPABASE_URL", "https://project.supabase.example");
      vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "1x00000000000000000000AA");
    };

    it("flag on and ready: the TopBar, section and hero CTAs open the modal", async () => {
      leadEnv();
      state.source = { load: async (s) => (s === "demo" ? withKey() : null) };
      const html = renderToStaticMarkup(await Page());
      expect(html).toContain('data-lead-opener="test_drive"');
      expect(html.match(/data-lead-opener="quote"/g)).toHaveLength(2); // one per model section
      expect(state.flag).toHaveBeenCalledWith(
        "showroom_lead_capture",
        "demo",
        undefined,
        undefined,
        expect.any(String),
      );
      // The key reaches the page only as the client's config, never as markup text.
      expect(html).not.toContain(KEY);
    });

    it("a car not on sale yet: every action of its own registers interest; the others don't change", async () => {
      leadEnv();
      const soon = withKey();
      soon.models[1]!.sale_status = "coming_soon";
      state.source = { load: async () => soon };
      const html = renderToStaticMarkup(await Page());
      const [suv, ev] = html.split('id="demo-ev"');
      expect(suv).toContain('data-lead-opener="quote"');
      expect(suv).not.toContain('data-lead-opener="interest"');
      // Its section and its one card.
      expect(ev!.match(/data-lead-opener="interest"/g)).toHaveLength(2);
      expect(ev).not.toContain('data-lead-opener="quote"');
      expect(ev).toContain("Coming soon · Price to be announced");
      expect(ev).toContain("Expected specification");
      expect(ev).not.toContain("Price on request");
    });

    it("the first car not on sale yet: the hero says so and registers interest; the form's list says so", async () => {
      leadEnv();
      const soon = withKey();
      soon.models[0]!.sale_status = "coming_soon";
      state.source = { load: async () => soon };
      const page = await Page();
      const html = renderToStaticMarkup(page);
      const hero = html.slice(
        html.indexOf('aria-roledescription="carousel"'),
        html.indexOf("range-title"),
      );
      expect(hero).toContain(">Coming soon</p>");
      expect(hero).toContain("Register your interest</button>");
      expect(hero).not.toContain("Book a Test Drive");
      // The lead form's props: it goes by the car chosen in it.
      const lead = (page.props as { children: { props: LeadCaptureProps }[] }).children
        .filter(Boolean)
        .at(-1)!.props;
      expect(lead.comingSoon).toEqual([soon.models[0]!.id]);
      expect(lead.interestOptions.map((o) => o.label)).toEqual([
        "Demo SUV · Coming soon",
        "Demo SUV · Base · Coming soon",
        "Demo SUV · Sport · Coming soon",
        "Demo EV",
        "Demo EV · Long Range",
      ]);
    });

    it("a car not on sale yet, lead capture off: it still says so, and its card's action is disabled", async () => {
      const soon = demoCatalog();
      soon.models[1]!.sale_status = "coming_soon";
      state.source = { load: async () => soon };
      state.flag.mockImplementation(async (flag) => flag !== "showroom_lead_capture");
      const html = renderToStaticMarkup(await Page());
      expect(html).not.toContain("data-lead-opener");
      expect(html).toContain("Coming soon · Price to be announced");
      expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Register your interest/);
    });

    it("flag off: no lead CTA anywhere, and the TopBar's button stays disabled", async () => {
      leadEnv();
      state.source = { load: async (s) => (s === "demo" ? withKey() : null) };
      state.flag.mockImplementation(async (flag) => flag !== "showroom_lead_capture");
      const html = renderToStaticMarkup(await Page());
      expect(html).not.toContain("data-lead-opener");
      expect(html).toMatch(new RegExp('<button[^>]*disabled=""[^>]*>Book a Test Drive'));
    });

    it("flag on but no capture key: fails closed and logs why (an error: leads are lost)", async () => {
      leadEnv();
      const errors = vi.spyOn(console, "error").mockImplementation(() => {});
      const html = renderToStaticMarkup(await Page());
      expect(html).not.toContain("data-lead-opener");
      const logged = errors.mock.calls.map((c) => String(c[0]));
      expect(
        logged.some(
          (l) => l.includes("showroom_lead_capture_unavailable") && l.includes("no_capture_key"),
        ),
      ).toBe(true);
    });
  });
});
