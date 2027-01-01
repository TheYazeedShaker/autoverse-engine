// Every row of tabs on a phone: one line that scrolls by itself while the page doesn't, the open tab in view, an arrow
// on each side with more to it, and a keyboard that reaches them all. At 390 and 320 px, on every page that has tabs.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { CLIENT_IDS } from "./fake-stack/clients.mjs";
import { control, proof, signInFully, staffEmail } from "./helpers";

test.beforeEach(async () => {
  await control("reset");
  for (const page of ["cars", "clients", "analytics", "ngen", "recycle-bin", "reports"])
    await control(page, { enabled: true });
  await control("page-visits", { enabled: true, ours: true });
  await control("system", { enabled: true, edit: true });
  await control("live", { distribution: true, edit: true });
});

const CLIENT = `/clients?client=${CLIENT_IDS.yearly}`;
const CAR = "/catalogue?car=ca400000-0000-4000-8000-000000000002";
/** The row's name, how many tabs it has, and each tab's address. */
const ROWS: [string, number, string[]][] = [
  ["Client sections", 4, ["profile", "plan", "studio", "report"].map((t) => `${CLIENT}&tab=${t}`)],
  [
    "Parts of the catalogue",
    4,
    ["cars", "brands", "links", "deleted"].map((v) => `/catalogue?view=${v}`),
  ],
  ["Parts of this car", 3, ["overview", "setup", "interactions"].map((t) => `${CAR}&tab=${t}`)],
  ["Parts of System", 3, ["configurators", "alerts", "n-gen"].map((t) => `/system?tab=${t}`)],
  ["Analytics parts", 3, ["configurators", "visits", "ngen"].map((t) => `/analytics?tab=${t}`)],
  ["Period", 5, ["7d", "month", "lastmonth"].map((p) => `/analytics?period=${p}`)],
  ["Page groups", 7, ["all", "pitch", "showroom"].map((g) => `/analytics?tab=visits&pages=${g}`)],
  ["Ways to look at it", 2, ["websites", "cars"].map((v) => `/distribution?view=${v}`)],
];

const rowOf = (page: Page, name: string) => {
  const nav = page.getByRole("main").getByRole("navigation", { name, exact: true });
  return { nav, links: nav.getByRole("link"), arrows: nav.locator("button[aria-hidden]") };
};

/** Where the open tab stands in what can be seen of its row, the arrows left out. */
const openInView = (page: Page, name: string) =>
  rowOf(page, name).nav.evaluate((nav) => {
    const box = nav.getBoundingClientRect();
    const open = nav.querySelector("[aria-current]")?.getBoundingClientRect();
    const [left, right] = ["left-0", "right-0"].map((side) =>
      nav.querySelector(`button.${side}`)?.getBoundingClientRect(),
    );
    return (
      open !== undefined &&
      open.left >= (left?.right ?? box.left) - 1 &&
      open.right <= (right?.left ?? box.right) + 1
    );
  });

/** The two phones: today's usual one, and the narrowest. */
const PHONES = [
  [390, 844],
  [320, 568],
] as const;
for (const [width, height] of PHONES)
  test(`every row of tabs is one line at ${width} px, with the open tab in view`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width, height });
    await signInFully(page, staffEmail("superadmin"));
    for (const [name, count, paths] of ROWS)
      for (const path of paths) {
        await page.goto(path);
        const { nav, links, arrows } = rowOf(page, name);
        await expect(links, path).toHaveCount(count);
        await expect.poll(() => openInView(page, name), path).toBe(true);
        const row = await nav.evaluate((el) => {
          const list = el.querySelector("ul") as HTMLElement;
          const tops = [...el.querySelectorAll("a")].map((a) => a.getBoundingClientRect().top);
          return {
            lines: new Set(tops.map(Math.round)).size,
            fits: list.scrollWidth <= list.clientWidth + 1,
            up: list.scrollHeight - list.clientHeight,
            page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          };
        });
        expect.soft(row, path).toMatchObject({ lines: 1, up: 0, page: 0 });
        expect.soft((await arrows.count()) > 0, `${path} says there is more`).toBe(!row.fits);
        await proof(page, `tabs-${width}-${path.replace(/\W+/g, "-")}`);
      }
  });

test("a client's tabs on a phone: an arrow shows the rest, and Tab reaches each one", async ({
  page,
}) => {
  const [width, height] = PHONES[0];
  await page.setViewportSize({ width, height });
  await signInFully(page, staffEmail("ops"));
  await page.goto(`${CLIENT}&tab=profile`);
  const { nav, links, arrows } = rowOf(page, "Client sections");
  await expect(arrows).toHaveCount(1);
  const { violations } = await new AxeBuilder({ page })
    .include('nav[aria-label="Client sections"]')
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);

  await arrows.click();
  await expect(nav.locator("button.right-0")).toHaveCount(0);
  await expect(nav.locator("button.left-0")).toHaveCount(1);
  await links.filter({ hasText: "Monthly report" }).click();
  await expect(page).toHaveURL(/tab=report/);
  await expect.poll(() => openInView(page, "Client sections")).toBe(true);

  // From the first to the last with the keyboard: each is in the row's own view when it has the focus.
  await links.first().focus();
  for (let i = 0; i < 4; i++) {
    await expect(links.nth(i)).toBeFocused();
    const seen = await links.nth(i).evaluate((a) => {
      const row = (a.closest("nav") as HTMLElement).getBoundingClientRect();
      const box = a.getBoundingClientRect();
      return box.left >= row.left - 1 && box.right <= row.right + 1;
    });
    expect(seen, `tab ${i + 1}`).toBe(true);
    await page.keyboard.press("Tab");
  }
});

test("on a computer the same tabs all show, with no arrow", async ({ page }) => {
  const [width, height] = [1440, 900];
  await page.setViewportSize({ width, height });
  await signInFully(page, staffEmail("superadmin"));
  for (const [name, count, paths] of ROWS) {
    await page.goto(paths[0] as string);
    const { links, arrows } = rowOf(page, name);
    await expect(links).toHaveCount(count);
    await expect(arrows).toHaveCount(0);
  }
});
