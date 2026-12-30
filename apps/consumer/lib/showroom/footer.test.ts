import { describe, expect, it, vi } from "vitest";
import { demoCatalog } from "./fixtures/demo-catalog";
import { buildFooter, countryName } from "./footer";

const build = (market: Partial<ReturnType<typeof demoCatalog>["market"]>) => {
  const log = vi.fn();
  const snapshot = demoCatalog();
  Object.assign(snapshot.market, market);
  return { footer: buildFooter(snapshot, log), log };
};

const link = (href: unknown) => ({ label_en: "Offers", label_ar: "العروض", href });
const column = (...links: unknown[]) => ({ title_en: "More", title_ar: "المزيد", links });

describe("buildFooter", () => {
  it("reads the brand-market's own fields", () => {
    const { footer, log } = build({
      hotline: "+20 2 0000-0000",
      contact_email: "hello@demo.example",
      footer_link_columns: [column(link("https://demo.example/offers"))],
      social_links: [{ label: "Instagram", href: "https://social.example/demo" }],
    });
    expect(footer.hotline).toEqual({ label: "+20 2 0000-0000", href: "tel:+20200000000" });
    expect(footer.email?.href).toBe("mailto:hello@demo.example");
    expect(footer.columns[0]?.links[0]?.href).toBe("https://demo.example/offers");
    expect(footer.social).toHaveLength(1);
    expect(log).not.toHaveBeenCalled();
  });

  it.each([
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "java\nscript:alert(1)",
    " javascript:alert(1)",
    "data:text/html,x",
    "http://demo.example/",
    "//demo.example/",
    "/relative",
    "https://bank.example@evil.example/",
    "",
    null,
    7,
  ])("never lets %j reach a link, and logs that one was left out", (href) => {
    const { footer, log } = build({
      footer_link_columns: [column(link(href), link("https://demo.example/ok"))],
      social_links: [{ label: "Bad", href }],
    });
    expect(footer.columns[0]?.links.map((l) => l.href)).toEqual(["https://demo.example/ok"]);
    expect(footer.social).toEqual([]);
    expect(log.mock.calls).toEqual([
      ["warn", "showroom_footer_dropped", { brand: "demo", count: 2 }],
    ]);
  });

  it("allows an email or a phone in a column, and only https for a social link", () => {
    const { footer } = build({
      footer_link_columns: [column(link("mailto:a@demo.example"), link("tel:19000"))],
      social_links: [{ label: "Phone", href: "tel:19000" }],
    });
    expect(footer.columns[0]?.links).toHaveLength(2);
    expect(footer.social).toEqual([]);
  });

  it("leaves out an empty column, an unknown shape, and anything in one language only", () => {
    const { footer } = build({
      footer_link_columns: [column(), "text", { ...column(link("https://a.example/")), extra: 1 }],
      footer_tagline_en: "Only English",
      footer_tagline_ar: "  ",
      cities_en: null,
      cities_ar: "القاهرة",
    });
    expect(footer.columns).toEqual([]);
    expect(footer.headline).toBeNull();
    expect(footer.cities).toBeNull();
  });

  it("keeps a footer short", () => {
    const { footer } = build({
      footer_link_columns: Array.from({ length: 5 }, () =>
        column(...Array.from({ length: 12 }, (_, i) => link(`https://demo.example/${i}`))),
      ),
    });
    expect(footer.columns).toHaveLength(2);
    expect(footer.columns[0]?.links).toHaveLength(8);
  });

  it("refuses an email that would add fields to the message", () => {
    expect(build({ contact_email: "a@demo.example?bcc=b@evil.example" }).footer.email).toBeNull();
  });
});

describe("countryName", () => {
  it("names the country in the page's language", () => {
    expect(countryName("EG", "en")).toBe("Egypt");
    expect(countryName("EG", "ar")).toBe("مصر");
  });
});
