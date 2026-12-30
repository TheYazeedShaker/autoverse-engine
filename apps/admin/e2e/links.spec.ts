// The Links page in a real browser, against the built admin and the contract fake: finding and sending a link,
// what may not be sent, changing one, the switch, and the layout with axe.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { control, proof, signInFully, staffEmail } from "./helpers";

const SALES = staffEmail("sales");
const MARKETING = staffEmail("marketing");
const row = (page: Page, name: string) =>
  page.getByRole("listitem").filter({ has: page.getByText(name, { exact: true }) });

test.beforeEach(async () => {
  await control("reset");
  await control("links", { enabled: true });
});

test("sales finds a link, copies it and sends it, and can't send one that is down", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await signInFully(page, SALES);
  await page.getByRole("navigation").getByRole("link", { name: "Links", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Links" })).toBeVisible();
  await expect(page.getByText("1 link doesn't work")).toBeVisible();
  await expect(page.getByRole("button", { name: /^(Edit|Add)/ })).toHaveCount(0);
  await expect(page.getByText("Old demo")).toHaveCount(0);

  await page.getByRole("searchbox", { name: "Find a link" }).fill("meeting");
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(1);
  await page.getByRole("button", { name: "Copy: Pitch, the intro" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "https://deck.studio.example/intro",
  );
  await expect(page.getByRole("link", { name: /^WhatsApp: Pitch/ })).toHaveAttribute(
    "href",
    /wa\.me\/\?text=Pitch.*deck\.studio\.example/,
  );

  await page.getByRole("searchbox").fill("");
  for (const [name, why] of [
    ["Pricing", "Taken down, so don't send it."],
    ["Demo dealer website", "It didn't answer the last check"],
  ] as const) {
    await expect(row(page, name)).toContainText(why);
    await expect(row(page, name).getByRole("button", { name: /^Copy/ })).toHaveCount(0);
    await expect(row(page, name).getByRole("link", { name: /^(WhatsApp|Email)/ })).toHaveCount(0);
  }
  await expect(
    row(page, "Showroom's admin").getByRole("link", { name: /^(WhatsApp|Email)/ }),
  ).toHaveCount(0);
  await expect(row(page, "Showroom")).toContainText("Send the password separately.");
});

test("check now asks each link once and says what it found", async ({ page }) => {
  await signInFully(page, SALES);
  await page.goto("/links");
  // Checked an hour ago: opening the page asks nobody.
  await expect(page.getByText(/^Checked /)).toBeVisible();
  await expect(page.getByText("1 link doesn't work")).toBeVisible();
  // None of the made-up addresses exists, so none answers.
  await page.getByRole("button", { name: "Check now" }).click();
  await expect(page.getByText("8 links don't work")).toBeVisible({ timeout: 15_000 });
});

test("opening the page checks what wasn't checked for a day, without holding it up", async ({
  page,
}) => {
  await control("links", { checked: "never" });
  await signInFully(page, SALES);
  // The check is held back, to see the page while it runs.
  let checks = 0;
  let go = () => {};
  const held = new Promise<void>((resolve) => (go = resolve));
  await page.route("**/links", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    checks++;
    await held;
    await route.continue();
  });
  await page.goto("/links");
  await expect(page.getByRole("status").getByText("Checking…")).toBeVisible();
  await expect(row(page, "Website")).toContainText("Checking…");
  await expect(row(page, "Website").getByRole("button", { name: /^Copy/ })).toBeVisible();
  await expect(page.getByText("Not checked")).toHaveCount(0);
  await page.getByRole("searchbox", { name: "Find a link" }).fill("meeting");
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(1);
  await page.getByRole("searchbox", { name: "Find a link" }).fill("");
  go();
  await expect(page.getByText("8 links don't work")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/^Checked /)).toBeVisible();
  expect(checks).toBe(1);
  // Opened again, by anybody: it was checked today.
  await page.reload();
  await expect(page.getByText(/^Checked /)).toBeVisible();
  await page.waitForTimeout(500);
  expect(checks).toBe(1);
});

test("a check that fails says nothing, and 'Not checked' stays true", async ({ page }) => {
  await control("links", { checked: "never" });
  await signInFully(page, SALES);
  await page.route("**/links", (route) =>
    route.request().method() === "POST" ? route.abort() : route.continue(),
  );
  await page.goto("/links");
  await expect(page.getByText("Not checked yet.")).toBeVisible();
  await expect(row(page, "Website")).toContainText("Not checked");
  await expect(page.getByRole("button", { name: "Check now" })).toBeEnabled();
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
});

test("marketing adds, changes and hides a link, and isn't saved over", async ({ page }) => {
  await signInFully(page, MARKETING);
  await page.goto("/links");
  await page.getByRole("button", { name: "Add a link" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Add the link" }).click();
  await expect(dialog.getByText("This is needed.")).toHaveCount(4);
  await dialog.getByRole("textbox", { name: "Name" }).fill("Case study");
  await dialog.getByRole("textbox", { name: "Address" }).fill("http://case.example");
  await dialog.getByRole("textbox", { name: "What it is for" }).fill("One project, start to end.");
  await dialog.getByRole("textbox", { name: "Who it is for" }).fill("Any client");
  await dialog.getByRole("button", { name: "Add the link" }).click();
  await expect(dialog.getByText("Start with https:// and a website's name.")).toBeVisible();
  await dialog.getByRole("textbox", { name: "Address" }).fill("https://case.example/one");
  await dialog.getByRole("combobox", { name: "Place in the group" }).selectOption("First");
  await dialog.getByRole("button", { name: "Add the link" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "To send to a client" }).getByRole("listitem").first(),
  ).toContainText("Case study");

  // Somebody else saves while the form is open: what was typed stays, and nothing is lost.
  await page.getByRole("button", { name: "Edit: Website" }).click();
  await control("links", { touch: "Website" });
  await dialog.getByRole("textbox", { name: "Name" }).fill("Our site");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByRole("alert")).toContainText(/somebody else changed this first/i);
  await expect(dialog.getByRole("textbox", { name: "Name" })).toHaveValue("Our site");
  await dialog.getByRole("button", { name: "Cancel" }).click();

  await page.getByRole("button", { name: "Edit: Case study" }).click();
  // Their own role is always in it, and "Only the owner" is the owner's to choose.
  const who = dialog.getByRole("combobox", { name: "Who sees it" });
  await expect(who.getByRole("option")).toHaveText(["Everybody", "Only some roles"]);
  await who.selectOption("Only some roles");
  await dialog.getByRole("checkbox", { name: "Sales" }).check();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row(page, "Case study")).toContainText(
    "Only the owner, Marketing and Sales see it.",
  );
  await page.getByRole("button", { name: "Edit: Case study" }).click();
  await dialog.getByRole("button", { name: "Hide this link" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row(page, "Case study")).toContainText("Hidden");
});

test("the owner keeps a link to themselves, and marketing doesn't see it", async ({ page }) => {
  await signInFully(page, staffEmail("superadmin"));
  await page.goto("/links");
  await expect(row(page, "Pitch, in full")).toContainText("Only the owner sees it.");
  await page.getByRole("button", { name: "Edit: Company profile" }).click();
  const dialog = page.getByRole("dialog");
  const who = dialog.getByRole("combobox", { name: "Who sees it" });
  await who.selectOption("Only some roles");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("Choose at least one role.")).toBeVisible();
  await who.selectOption("Only the owner");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row(page, "Company profile")).toContainText("Only the owner sees it.");
  await page.context().clearCookies();
  await signInFully(page, MARKETING);
  await page.goto("/links");
  await expect(row(page, "Website")).toBeVisible();
  await expect(page.getByText(/Company profile|Pitch, in full/)).toHaveCount(0);
});

test("brochures, configurators and visits, for who can open those pages", async ({ page }) => {
  await control("cars", { enabled: true, mode: "figures" });
  await control("brochures", { enabled: true });
  await control("analytics", { enabled: true });
  await control("page-visits", { enabled: true, ours: true });
  await signInFully(page, SALES);
  await page.goto("/links");
  await expect(page.getByRole("link", { name: "Go to the Catalogue" })).toHaveAttribute(
    "href",
    "/catalogue",
  );
  await expect(
    row(page, "Company profile").getByRole("link", { name: "88 visits" }),
  ).toHaveAttribute("href", /pages=profile$/);
  await expect(row(page, "Website")).toContainText("Visits aren't counted");
  await page.context().clearCookies();
  await signInFully(page, staffEmail("hr"));
  await page.goto("/links");
  await expect(row(page, "Company profile")).toBeVisible();
  await expect(page.getByRole("link", { name: /visits|Go to/ })).toHaveCount(0);
  await expect(page.getByText("Visits aren't counted")).toHaveCount(0);
});

test("the kill path, and a database without it", async ({ page }) => {
  await signInFully(page, MARKETING);
  await control("links", { mode: "missing" });
  await page.goto("/links");
  await expect(page.getByText("Links can't be shown yet")).toBeVisible();
  await control("links", { enabled: false });
  await page.goto("/links");
  await expect(page.getByText("There's no admin page at this address.")).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Links", exact: true })).toHaveCount(0);
});

for (const [width, height] of [
  [390, 844],
  [768, 1024],
  [1440, 900],
] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`${width} px, ${colorScheme}`, () => {
      test.use({ viewport: { width, height }, colorScheme });
      test("everything fits, targets are 44 px, axe finds nothing", async ({ page }) => {
        await page.emulateMedia({ reducedMotion: "reduce", colorScheme });
        await signInFully(page, MARKETING);
        await page.goto("/links");
        await expect(row(page, "Old demo")).toBeVisible();
        for (const part of ["list", "form"]) {
          if (part === "form") await page.getByRole("button", { name: "Edit: Website" }).click();
          const layout = await page.evaluate(() => ({
            overflows: document.documentElement.scrollWidth > window.innerWidth,
            small: [...document.querySelectorAll("main button, main a, main input")].flatMap(
              (el) => {
                const box = el.getBoundingClientRect();
                return box.width > 0 && box.height < 44 ? [el.textContent] : [];
              },
            ),
          }));
          expect(layout, part).toEqual({ overflows: false, small: [] });
          const { violations } = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
            .analyze();
          expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
          await proof(page, `links-${part}-${width}-${colorScheme}`);
        }
      });
    });
  }
}
