// A3b's shell in a real browser, against the built admin and the contract fake: the brief's journey
// (sign in with password and TOTP, the shell, a market held across a reload, the theme, an allowed and
// a refused area, the kill path), the layout at 390, 768 and 1440 px, and axe and reduced motion on
// the shell's own parts. Fixture accounts and fixture markets (QX, QY, QZ) only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { mayAccess, readRoleMatrix } from "./fake-stack/role-matrix.mjs";
import { control, expectShell, openAccountMenu, proof, signInFully, staffEmail } from "./helpers";

const OPS = staffEmail("ops");
const VIEWER = staffEmail("read_only");
const SUPER = staffEmail("superadmin");
const matrix = readRoleMatrix();

/** The brief's widths (rule B: 390, 768 and 1440 px), each with a usual height. Test inputs. */
const SCREENS = {
  phone: [390, 844],
  tablet: [768, 1024],
  desktop: [1440, 900],
  laptop: [1280, 720],
  /** The phone turned on its side: past md, so the sidebar shows instead of the drawer. */
  phoneLandscape: [844, 390],
} as const;
const screen = (name: keyof typeof SCREENS) => {
  const [width, height] = SCREENS[name];
  return { width, height };
};

const nav = (page: Page) => page.getByRole("navigation", { name: "Admin areas" });
const market = (page: Page) => page.getByRole("button", { name: /^Market: / });
/** The switcher shows this market (its name is its own text: "Market: QY"). */
const expectMarket = (page: Page, name: string) =>
  expect(market(page)).toHaveAccessibleName(`Market: ${name}`);
const option = (page: Page, name: string) => page.getByRole("menuitemradio", { name });
const themeToggle = (page: Page) => page.getByRole("button", { name: /^(Dark|Light) theme$/ });

/** Wider than the window: something scrolls sideways. */
const overflowsSideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);

/** Every visible button and link (and form control) smaller than 44 px either way. */
async function smallTargets(page: Page, scope = "body"): Promise<string[]> {
  return page.evaluate((selector) => {
    const root = document.querySelector(selector);
    if (!root) return ["no scope"];
    const small: string[] = [];
    for (const el of root.querySelectorAll<HTMLElement>(
      "a[href], button, [role=menuitem], [role=menuitemradio], input, select",
    )) {
      const box = el.getBoundingClientRect();
      const hidden = box.width === 0 && box.height === 0;
      const srOnly = getComputedStyle(el).position === "absolute" && box.width <= 1;
      if (hidden || srOnly || el.closest("[hidden]")) continue;
      if (box.width < 44 || box.height < 44)
        small.push(
          `${el.tagName.toLowerCase()} "${el.textContent?.trim() || el.getAttribute("aria-label")}" ${Math.round(box.width)}x${Math.round(box.height)}`,
        );
    }
    return small;
  }, scope);
}

test.beforeEach(async () => {
  await control("reset");
});

test("the journey: sign in, the shell, a market held across a reload, the theme, an allowed and a refused area", async ({
  page,
}) => {
  await signInFully(page, VIEWER);
  await expectShell(page, "Fixture read only, Viewer");
  await expect(page.getByText("Overview arrives in A6.")).toBeVisible();

  // The sidebar: exactly the areas the table lets a viewer read, in its order, the current one marked.
  const allowed = matrix.areas.filter((a) => mayAccess(matrix, "read_only", a, "r"));
  await expect(nav(page).getByRole("link")).toHaveCount(allowed.length);
  await expect(nav(page).getByRole("link", { name: "Overview" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(nav(page).getByRole("link", { name: "System" })).toHaveCount(0);

  // The market: "All markets" to start, a choice, and the choice still there after a reload.
  await expectMarket(page, "All markets");
  await market(page).click();
  await expect(page.getByRole("menuitemradio")).toHaveText(["All markets", "QX", "QY", "QZ"]);
  await expect(option(page, "All markets")).toHaveAttribute("aria-checked", "true");
  await option(page, "QY").click();
  await expectMarket(page, "QY");
  await expect(page.getByRole("main")).toHaveAttribute("data-market", "QY");
  await page.reload();
  await expectMarket(page, "QY");
  await expect(page.getByRole("main")).toHaveAttribute("data-market", "QY");

  // The theme: the toggle names the theme it switches to; the choice is drawn from the first paint
  // after a reload.
  const ink = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const light = await ink();
  await expect(themeToggle(page)).toHaveAccessibleName("Dark theme");
  await themeToggle(page).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(themeToggle(page)).toHaveAccessibleName("Light theme");
  const dark = await ink();
  expect(dark).not.toBe(light);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(await ink()).toBe(dark);
  await themeToggle(page).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

  // An allowed area, from the sidebar: the shell, its line, the market still chosen.
  await nav(page).getByRole("link", { name: "Analytics" }).click();
  await expect(page).toHaveURL(/\/analytics$/);
  await expectShell(page, "Fixture read only, Viewer", "Analytics");
  await expect(page.getByText("Analytics arrives in A19b.")).toBeVisible();
  await expectMarket(page, "QY");

  // A refused one: the guard's "no access" page, as in A3a.
  await page.goto("/system");
  await expect(page).toHaveURL(/\/no-access$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "You don't have access to this.",
  );
});

test("someone else on the same browser starts from All markets, not from the last person's", async ({
  page,
}) => {
  await signInFully(page, OPS);
  await market(page).click();
  await option(page, "QX").click();
  await expectMarket(page, "QX");
  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/signed-out$/);
  await signInFully(page, VIEWER);
  await expectMarket(page, "All markets");
});

test("a company-wide page ignores the market and says All markets", async ({ page }) => {
  await signInFully(page, SUPER);
  await market(page).click();
  await option(page, "QZ").click();
  await expectMarket(page, "QZ");
  for (const [path, label] of [
    ["/finance", "Finance"],
    ["/changes", "Changes"],
    ["/system", "System"],
    ["/staff", "Staff"],
    ["/access", "Access"],
  ] as const) {
    await page.goto(path);
    await expectShell(page, "Fixture superadmin, Owner", label);
    await expect(market(page)).toHaveCount(0);
    await expect(page.getByRole("banner").getByText("All markets", { exact: true })).toBeVisible();
    await expect(page.getByRole("main")).toHaveAttribute("data-market", "all");
  }
  // Back on a market page, the choice is still there.
  await page.goto("/leads");
  await expectMarket(page, "QZ");
});

test("a superadmin sees every area with a page of its own, each with its one line", async ({
  page,
}) => {
  await signInFully(page, SUPER);
  const links = nav(page).getByRole("link");
  // Fifteen areas; protection is inside the Catalogue.
  await expect(links).toHaveCount(14);
  const paths = await links.evaluateAll((els) => els.map((el) => el.getAttribute("href")));
  for (const path of paths) {
    await page.goto(path!);
    await expect(page.getByRole("main").getByText(/ arrives in A[0-9]+b?\.$/)).toBeVisible();
  }
});

test("the account menu names the person and their role, and signs out", async ({ page }) => {
  await signInFully(page, OPS);
  await openAccountMenu(page);
  const menu = page.getByRole("menu");
  await expect(menu.getByText("Fixture ops", { exact: true })).toBeVisible();
  await expect(menu.getByText("Operations", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  // A market choice, so sign-out has one to clear (it names the person's user id).
  await market(page).click();
  await option(page, "QY").click();
  await expect(page.getByRole("main")).toHaveAttribute("data-market", "QY");
  const marketCookie = async () =>
    (await page.context().cookies()).filter((c) => c.name === "admin_market");
  expect(await marketCookie()).toHaveLength(1);
  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/signed-out$/);
  expect(await marketCookie()).toEqual([]);
  await page.goto("/");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("a choice that can't be kept goes back and says so, and the page stays", async ({ page }) => {
  await signInFully(page, OPS, "/leads");
  // The markets read fails only after the page has listed them, so the action can't check the choice.
  await control("markets-down", { enabled: true });
  await market(page).click();
  await option(page, "QX").click();
  await expect(page.getByRole("status").filter({ hasText: "Market not saved" })).toHaveText(
    "Market not saved. Try again.",
  );
  await expectMarket(page, "All markets");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Leads");
  await control("markets-down", { enabled: false });
  await market(page).click();
  await option(page, "QX").click();
  await expect(page.getByRole("main")).toHaveAttribute("data-market", "QX");
  await expect(page.getByRole("status").filter({ hasText: "Market not saved" })).toHaveCount(0);
});

test("a forged cookie for a market the database doesn't return reads as All markets", async ({
  page,
}) => {
  await signInFully(page, OPS);
  // The action's own refusals are tested in app/actions/market.test.ts; this is the read side.
  await page.context().addCookies([
    {
      name: "admin_market",
      value: "00000000-0000-4000-8000-000000000002.QW",
      url: "http://localhost:3100",
    },
  ]);
  await page.reload();
  await expectMarket(page, "All markets");
});

test.describe("the kill path", () => {
  test("admin_portal off: the shell's pages answer 404, signed in or not", async ({ page }) => {
    await signInFully(page, OPS);
    await control("flag", { enabled: false });
    for (const path of ["/", "/leads", "/system", "/finance"]) {
      expect((await page.goto(path))?.status(), path).toBe(404);
    }
  });
});

// ------------------------------------------------------------------ the layout at each width
test.describe("phone, 390 px", () => {
  test.use({ viewport: screen("phone") });

  test("the sidebar is a drawer, nothing scrolls sideways, every target is 44 px", async ({
    page,
  }) => {
    await signInFully(page, SUPER, "/leads");
    await expect(nav(page)).toHaveCount(0);
    // Everything in the top bar stays, the environment included; the theme toggle is its dot.
    const bar = page.getByRole("banner");
    await expect(bar.getByText(/^(Local|Preview|Production)$/)).toBeVisible();
    await expect(themeToggle(page)).toHaveAccessibleName("Dark theme");
    await expect(market(page)).toBeVisible();
    expect(await overflowsSideways(page)).toBe(false);
    expect(await smallTargets(page, "header")).toEqual([]);
    await proof(page, "shell-390-light");

    await page.getByRole("button", { name: "Menu" }).click();
    const drawer = page.getByRole("dialog");
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole("link")).toHaveCount(14);
    expect(await smallTargets(page, "[role=dialog]")).toEqual([]);
    await proof(page, "shell-390-drawer");
    await drawer.getByRole("link", { name: "Analytics" }).click();
    await expect(page).toHaveURL(/\/analytics$/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await overflowsSideways(page)).toBe(false);
  });

  test("turning the phone on its side closes the drawer and leaves the page usable", async ({
    page,
  }) => {
    await signInFully(page, SUPER, "/leads");
    await page.getByRole("button", { name: "Menu" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.setViewportSize(screen("phoneLandscape"));
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator("body")).not.toHaveCSS("pointer-events", "none");
    await nav(page).getByRole("link", { name: "Analytics" }).click();
    await expect(page).toHaveURL(/\/analytics$/);
  });

  test("the market list and the account menu fit", async ({ page }) => {
    await signInFully(page, SUPER, "/leads");
    await market(page).click();
    await expect(page.getByRole("menu")).toBeVisible();
    expect(await smallTargets(page, "[role=menu]")).toEqual([]);
    expect(await overflowsSideways(page)).toBe(false);
    await page.keyboard.press("Escape");
    await openAccountMenu(page);
    expect(await smallTargets(page, "[role=menu]")).toEqual([]);
    expect(await overflowsSideways(page)).toBe(false);
  });
});

test.describe("tablet, 768 px", () => {
  test.use({ viewport: screen("tablet") });

  test("the sidebar is its icons, each link still named", async ({ page }) => {
    await signInFully(page, SUPER, "/leads");
    await expect(nav(page).getByRole("link")).toHaveCount(14);
    await expect(nav(page).getByRole("link", { name: "Leads" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    const width = await page.locator("aside").evaluate((el) => el.getBoundingClientRect().width);
    expect(width).toBe(68);
    await expect(page.getByRole("button", { name: "Collapse" })).toBeHidden();
    expect(await overflowsSideways(page)).toBe(false);
    expect(await smallTargets(page)).toEqual([]);
    await proof(page, "shell-768-light");
  });
});

test.describe("desktop, 1440 px", () => {
  test.use({ viewport: screen("desktop") });

  test("a market chosen by keyboard hands focus back to the switcher", async ({ page }) => {
    await signInFully(page, OPS, "/leads");
    await market(page).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menu")).toBeVisible();
    await expect(option(page, "All markets")).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(option(page, "QX")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(market(page)).toBeFocused();
    // Still there once the server has answered and the page has rendered again for that market.
    await expect(page.getByRole("main")).toHaveAttribute("data-market", "QX");
    await expect(market(page)).toBeFocused();
    await expectMarket(page, "QX");
  });

  test("the sidebar folds to its icons and stays folded", async ({ page }) => {
    await signInFully(page, SUPER, "/leads");
    const aside = page.locator("aside");
    expect(await aside.evaluate((el) => el.getBoundingClientRect().width)).toBe(232);
    expect(await smallTargets(page)).toEqual([]);
    await proof(page, "shell-1440-light");
    const collapse = page.getByRole("button", { name: "Collapse" });
    await expect(collapse).toHaveAttribute("aria-expanded", "true");
    await collapse.click();
    expect(await aside.evaluate((el) => el.getBoundingClientRect().width)).toBe(68);
    await expect(page.getByRole("button", { name: "Expand" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await page.reload();
    expect(await aside.evaluate((el) => el.getBoundingClientRect().width)).toBe(68);
    await expect(nav(page).getByRole("link", { name: "Leads" })).toBeVisible();
    await page.getByRole("button", { name: "Expand" }).click();
    expect(await aside.evaluate((el) => el.getBoundingClientRect().width)).toBe(232);
  });

  test("dark, for the proof", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await signInFully(page, SUPER, "/leads");
    await expect(themeToggle(page)).toHaveAccessibleName("Light theme");
    await proof(page, "shell-1440-dark");
    await page.setViewportSize(screen("phone"));
    await proof(page, "shell-390-dark");
    await page.setViewportSize(screen("tablet"));
    await proof(page, "shell-768-dark");
  });
});

// ------------------------------------------------------------------ axe and reduced motion
interface ShellScreen {
  name: string;
  open: (page: Page) => Promise<void>;
}

const SHELL_SCREENS: ShellScreen[] = [
  { name: "shell, a market page", open: (page) => signInFully(page, SUPER, "/leads") },
  { name: "shell, a company-wide page", open: (page) => signInFully(page, SUPER, "/system") },
  {
    name: "shell, the market list open",
    open: async (page) => {
      await signInFully(page, OPS, "/leads");
      await market(page).click();
      await expect(page.getByRole("menu")).toBeVisible();
    },
  },
  {
    name: "shell, the account menu open",
    open: async (page) => {
      await signInFully(page, OPS);
      await openAccountMenu(page);
    },
  },
  {
    name: "shell, the phone drawer open",
    open: async (page) => {
      await page.setViewportSize(screen("phone"));
      await signInFully(page, OPS);
      await page.getByRole("button", { name: "Menu" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
    },
  },
  {
    name: "shell, folded sidebar",
    open: async (page) => {
      await page.setViewportSize(screen("desktop"));
      await signInFully(page, OPS);
      await page.getByRole("button", { name: "Collapse" }).click();
    },
  },
];

for (const scheme of ["light", "dark"] as const) {
  test.describe(`axe, ${scheme} theme`, () => {
    test.use({ colorScheme: scheme });
    for (const shot of SHELL_SCREENS) {
      test(`axe: ${shot.name}`, async ({ page }) => {
        await shot.open(page);
        const { violations, passes } = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(passes.length, "axe ran its checks").toBeGreaterThan(10);
        expect(
          violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
        ).toEqual([]);
      });
    }
  });
}

test("reduced motion: nothing in the shell moves", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const shot of SHELL_SCREENS) {
    await control("reset");
    await page.context().clearCookies();
    await page.setViewportSize(screen("laptop"));
    await shot.open(page);
    const moving = await page.evaluate(() => {
      const found: string[] = [];
      for (const el of document.querySelectorAll("*")) {
        const style = getComputedStyle(el);
        const durations = style.transitionDuration.split(",").map((d) => parseFloat(d));
        const transitions = style.transitionProperty !== "none" && durations.some((d) => d > 0);
        const animates = style.animationName !== "none" && parseFloat(style.animationDuration) > 0;
        if (transitions || animates) found.push(`${el.tagName.toLowerCase()}.${el.className}`);
      }
      for (const animation of document.getAnimations()) found.push(`animation:${animation.id}`);
      return found;
    });
    expect(moving, shot.name).toEqual([]);
  }
});
