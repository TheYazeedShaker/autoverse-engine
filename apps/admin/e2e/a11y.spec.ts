// axe on every sign-in and status screen, in the light and the dark theme (the admin follows the
// system's until A3b's theme switch), and reduced motion: with it set, nothing on these screens moves.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { control, passwordStep, signInFully, staffEmail, submitPassword } from "./helpers";

const OPS = staffEmail("ops");

interface Screen {
  name: string;
  open: (page: Page) => Promise<void>;
}

const at = (path: string) => async (page: Page) => {
  await page.goto(path);
};

const SCREENS: Screen[] = [
  { name: "sign-in", open: at("/sign-in") },
  {
    name: "sign-in, wrong password",
    open: async (page) => {
      await page.goto("/sign-in");
      await submitPassword(page, OPS, "not-the-password");
      await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
    },
  },
  { name: "invite landing", open: at("/welcome") },
  { name: "email link", open: at("/sign-in/link") },
  {
    name: "email link, sent",
    open: async (page) => {
      await page.goto("/sign-in/link");
      await page.getByRole("textbox", { name: "Email", exact: true }).fill(OPS);
      await page.getByRole("button", { name: "Send the link" }).click();
      await expect(page.getByText(/is on its way/)).toBeVisible();
    },
  },
  { name: "forgot password", open: at("/sign-in/forgot") },
  { name: "TOTP step", open: (page) => passwordStep(page, OPS) },
  {
    name: "TOTP set-up",
    open: async (page) => {
      await passwordStep(page, "new-staff@staff.example.test");
      await page.getByRole("button", { name: "Set up my authenticator app" }).click();
      await expect(page.getByRole("img")).toBeVisible();
    },
  },
  { name: "shell home", open: (page) => signInFully(page, OPS) },
  {
    name: "set password",
    open: async (page) => {
      await signInFully(page, OPS);
      await page.goto("/set-password");
    },
  },
  {
    name: "not found",
    open: async (page) => {
      await signInFully(page, OPS);
      await page.goto("/no-such-page");
    },
  },
  { name: "signed out", open: at("/signed-out") },
  { name: "signed out: switched off", open: at("/signed-out?reason=inactive") },
  { name: "signed out: not staff", open: at("/signed-out?reason=not_staff") },
  { name: "no access", open: at("/no-access") },
  { name: "link expired", open: at("/link-expired") },
  { name: "too many attempts", open: at("/too-many-attempts") },
  { name: "something went wrong", open: at("/went-wrong") },
];

test.beforeEach(async () => {
  await control("reset");
});

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });
    for (const screen of SCREENS) {
      test(`axe: ${screen.name}`, async ({ page }) => {
        await screen.open(page);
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

/** Every element that would move: a running animation, or a transition with a duration. */
async function moving(page: Page): Promise<string[]> {
  return page.evaluate(() => {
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
}

test.describe("reduced motion", () => {
  test("nothing moves on any screen", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const screen of SCREENS) {
      await control("reset");
      await screen.open(page);
      expect(await moving(page), screen.name).toEqual([]);
    }
  });

  test("the check sees motion when reduced motion is off (it isn't blind)", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/sign-in");
    expect((await moving(page)).length).toBeGreaterThan(0);
  });
});
