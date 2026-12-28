// The Leads page (A9) in a real browser, against the built admin and the contract fake: the older
// leads for someone who may read them (filters, pages, masked), the refusals, the kill path, the
// loading, empty and error states, and axe, layout and reduced motion on them. Made-up people only
// (e2e/fake-stack/legacy-leads.mjs).
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { legacyLeads } from "./fake-stack/legacy-leads.mjs";
import { control, expectShell, proof, requestLog, signInFully, staffEmail } from "./helpers";

const SALES = staffEmail("sales");
const TOTAL = legacyLeads().length;
const READ = "/rest/v1/rpc/admin_legacy_leads";

const SCREENS = { phone: [390, 844], tablet: [768, 1024], desktop: [1440, 900] } as const;
const sized = (name: keyof typeof SCREENS) => {
  const [width, height] = SCREENS[name];
  return { width, height };
};

const tab = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Leads sections" }).getByRole("link", { name });
const showing = (page: Page, text: string) =>
  expect(page.getByRole("main").getByText(text, { exact: true })).toBeVisible();

test.beforeEach(async () => {
  await control("reset");
  await control("leads-flag", { enabled: true });
});

test("the journey: sales reads the older leads, masked, filters them and turns the page", async ({
  page,
}) => {
  // Everything the browser is sent: pages, and the data of in-app moves.
  const bodies: Promise<string>[] = [];
  page.on("response", (res) => {
    if (res.url().includes("/leads")) bodies.push(res.text().catch(() => ""));
  });
  await signInFully(page, SALES, "/leads");
  await expectShell(page, "Fixture sales, Sales", "Leads");
  await expect(tab(page, "Older leads")).toHaveAttribute("aria-current", "page");
  await showing(page, `Showing 1–50 of ${TOTAL}`);
  const first = page.getByRole("row").nth(1);
  await expect(first).toContainText("Fixture Person 01");
  await expect(first).toContainText("+*******00");
  await expect(page.getByRole("main").getByText(/read-only and can't be exported/)).toBeVisible();
  await expect(page.getByRole("button", { name: /export|reveal/i })).toHaveCount(0);

  await page.getByRole("link", { name: "Older", exact: true }).click();
  await showing(page, `Showing 51–${TOTAL} of ${TOTAL}`);
  await expect(page).toHaveURL(/page=2/);
  await page.getByRole("link", { name: "Newer", exact: true }).click();
  await showing(page, `Showing 1–50 of ${TOTAL}`);

  await page.getByRole("textbox", { name: "Brand ID" }).fill("fixture-brand-b");
  await page.getByRole("button", { name: "Show" }).click();
  const ofB = legacyLeads().filter((l) => l.brand_id === "fixture-brand-b").length;
  await showing(page, `Showing 1–${ofB} of ${ofB}`);
  await expect(page).toHaveURL(/brand=fixture-brand-b/);
  await expect(page.getByRole("form", { name: "Older leads" })).toHaveCount(1);

  // A phone in the brand box never leaves the browser.
  const before = page.url();
  for (const phone of ["+999 100 200 300", "999100200300"]) {
    await page.getByRole("textbox", { name: "Brand ID" }).fill(phone);
    await page.getByRole("button", { name: "Show" }).click();
    expect(page.url()).toBe(before);
  }

  const sent = (await Promise.all(bodies)).join("\n");
  expect(sent).toContain("Fixture Person 01");
  for (const raw of legacyLeads()) {
    expect(sent).not.toContain(raw.phone);
    if (raw.email) expect(sent).not.toContain(raw.email);
    if (raw.notes) expect(sent).not.toContain(raw.notes);
  }
});

test("the inbox says plainly that new leads aren't shown yet, and reads nothing", async ({
  page,
}) => {
  await signInFully(page, SALES);
  await page.goto("/leads?tab=inbox");
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(
    "New leads aren't shown here yet",
  );
  expect((await requestLog()).filter((r) => r.path === READ)).toEqual([]);
  await page.getByRole("link", { name: "See older leads" }).click();
  await showing(page, `Showing 1–50 of ${TOTAL}`);
});

test("the chosen market doesn't filter older leads, and the page says why", async ({ page }) => {
  await signInFully(page, SALES, "/leads");
  await page.getByRole("button", { name: /^Market: / }).click();
  await page.getByRole("menuitemradio", { name: "QX" }).click();
  await expect(page.getByRole("main")).toHaveAttribute("data-market", "QX");
  await showing(page, `Showing 1–50 of ${TOTAL}`);
  await page.getByRole("button", { name: "About older leads and markets" }).click();
  await expect(page.getByRole("tooltip")).toContainText("Older leads carry no market");
});

test("a role without the leads area never opens the page or reads a lead", async ({ page }) => {
  await signInFully(page, staffEmail("finance"));
  await page.goto("/leads");
  await expect(page).toHaveURL(/\/no-access$/);
  expect((await requestLog()).filter((r) => r.path === READ)).toEqual([]);
});

test("the kill path: admin_leads off, the page is its one line and no lead is read", async ({
  page,
}) => {
  await signInFully(page, SALES, "/leads");
  await showing(page, `Showing 1–50 of ${TOTAL}`);
  const reads = async () => (await requestLog()).filter((r) => r.path === READ).length;
  const before = await reads();
  await control("leads-flag", { enabled: false });
  await page.goto("/leads?tab=older");
  await expect(page.getByText("Leads arrives in A9.")).toBeVisible();
  await expect(page.getByText(/Fixture Person/)).toHaveCount(0);
  expect(await reads()).toBe(before);
});

test("empty, bad filters, and a failed read that works when tried again", async ({ page }) => {
  await signInFully(page, SALES);
  await control("legacy-leads", { mode: "empty" });
  await page.goto("/leads");
  await expect(page.getByText("No older leads in these dates.")).toBeVisible();

  await control("legacy-leads", { mode: "ok" });
  await page.goto("/leads?tab=older&from=2026-02-30&to=x&brand=a%20b");
  await expect(
    page.getByRole("status").filter({ hasText: "Those dates can't be used" }),
  ).toHaveText(
    "Those dates can't be used, so the last 90 days are shown. That isn't a brand ID, so every brand is shown.",
  );

  for (const mode of ["down", "unmasked"]) {
    await control("legacy-leads", { mode });
    await page.goto("/leads");
    const alert = page.getByRole("main").getByRole("alert");
    await expect(alert).toContainText("Older leads couldn't be loaded.");
    await expect(page.getByText(/Fixture Person/)).toHaveCount(0);
    await control("legacy-leads", { mode: "ok" });
    await alert.getByRole("link", { name: "Try again" }).click();
    await showing(page, `Showing 1–50 of ${TOTAL}`);
  }
});

// ------------------------------------------------------------------ layout, axe, reduced motion
for (const name of ["phone", "tablet", "desktop"] as const) {
  test(`${name}: nothing scrolls sideways and every target is 44 px`, async ({ page }) => {
    await page.setViewportSize(sized(name));
    await signInFully(page, SALES, "/leads");
    await showing(page, `Showing 1–50 of ${TOTAL}`);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    ).toBe(false);
    const small = await page.locator("main a[href], main button, main input").evaluateAll((els) =>
      els
        .map((el) => ({ el, box: el.getBoundingClientRect() }))
        .filter(({ box }) => box.width > 0 && (box.width < 44 || box.height < 44))
        .map(({ el, box }) => `${el.textContent} ${box.width}x${box.height}`),
    );
    expect(small).toEqual([]);
    await proof(page, `leads-older-${name}-light`);
    await page.emulateMedia({ colorScheme: "dark" });
    await proof(page, `leads-older-${name}-dark`);
  });
}

const STATES: { name: string; mode: string; path: string; ready: string }[] = [
  { name: "older leads", mode: "ok", path: "/leads", ready: `Showing 1–50 of ${TOTAL}` },
  { name: "none", mode: "empty", path: "/leads", ready: "No older leads in these dates." },
  { name: "failed", mode: "down", path: "/leads", ready: "Older leads couldn't be loaded." },
  {
    name: "inbox",
    mode: "ok",
    path: "/leads?tab=inbox",
    ready: "New leads aren't shown here yet",
  },
];

for (const scheme of ["light", "dark"] as const) {
  for (const state of STATES) {
    test(`axe, ${scheme}: ${state.name}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await signInFully(page, SALES);
      await control("legacy-leads", { mode: state.mode });
      for (const size of ["desktop", "phone"] as const) {
        await page.setViewportSize(sized(size));
        await page.goto(state.path);
        await showing(page, state.ready);
        const { violations, passes } = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(passes.length, "axe ran its checks").toBeGreaterThan(10);
        expect(
          violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
        ).toEqual([]);
      }
    });
  }
}

test("reduced motion: nothing on the page moves", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signInFully(page, SALES, "/leads");
  await showing(page, `Showing 1–50 of ${TOTAL}`);
  const moving = await page.evaluate(() =>
    [...document.querySelectorAll("*")]
      .filter((el) => {
        const s = getComputedStyle(el);
        const lasts = (value: string) => value.split(",").some((d) => parseFloat(d) > 0);
        return (
          (s.transitionProperty !== "none" && lasts(s.transitionDuration)) ||
          (s.animationName !== "none" && lasts(s.animationDuration))
        );
      })
      .map((el) => el.outerHTML.slice(0, 80)),
  );
  expect(moving).toEqual([]);
});
