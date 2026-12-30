// Working an older test-drive request (A9, editing step 2) in a real browser, against the built admin and the
// contract fake with admin-mutate's own handler: opening one, reveal, status and note, somebody else first, what
// sales gets, the kill path, a database without it, and axe and the layout at 390, 768 and 1440 px in both
// themes. Made-up people only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { legacyLeads } from "./fake-stack/legacy-leads.mjs";
import { control, proof, requestLog, signInFully, staffEmail } from "./helpers";

const [OPS, SALES] = [staffEmail("ops"), staffEmail("sales")];
// "Contacted", with an email and an answer of its own.
const LEAD = legacyLeads()[1]!;
const ONE = `/leads?lead=older-${LEAD.id}`;
const main = (page: Page) => page.getByRole("main");

test.beforeEach(async () => {
  await control("reset");
  await control("leads-flag", { enabled: true });
  await control("older-lead", { enabled: true });
});

test("with only older requests, the grey Export says why", async ({ page }) => {
  await control("new-leads", { mode: "empty" });
  await signInFully(page, OPS);
  await page.goto("/leads");
  await expect(main(page).getByRole("button", { name: "Export new leads" })).toBeDisabled();
  await expect(main(page).getByText(/^Nothing to export: these are all older/)).toBeVisible();
  const [width, height] = [390, 844];
  await page.setViewportSize({ width, height });
  await proof(page, "leads-export-why-390");
});

test("operations opens one from the list, reveals, moves it on and writes a note", async ({
  page,
}) => {
  const bodies: Promise<string>[] = [];
  page.on("response", (res) => {
    if (res.url().includes("/leads")) bodies.push(res.text().catch(() => ""));
  });
  await signInFully(page, OPS);
  await page.goto("/leads");
  await expect(main(page).getByText(/so they can't be exported/)).toBeVisible();
  await page.getByRole("link", { name: LEAD.name }).click();
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(LEAD.name);
  await expect(page).toHaveURL(new RegExp(`lead=older-${LEAD.id}$`));
  await expect(main(page)).toContainText("Not recorded: the older form didn't ask");
  await expect(page.getByRole("region", { name: "Their answers" })).toContainText(LEAD.notes!);
  await expect(main(page).getByRole("button", { name: /export/i })).toHaveCount(0);
  const before = (await Promise.all(bodies)).join("\n");
  expect(before).toContain(LEAD.name);
  expect(before).not.toContain(LEAD.phone);
  expect(before).not.toContain(LEAD.email);

  await page.getByRole("button", { name: /^Reveal phone/ }).click();
  await expect(page.getByText(LEAD.phone, { exact: true })).toBeVisible();
  // Only the four statuses an older request can have.
  const change = page.getByRole("combobox", { name: "Change to" });
  await expect(change.getByRole("option")).toHaveText(["New", "Scheduled", "Closed"]);
  await change.selectOption("Scheduled");
  await page.getByRole("button", { name: "Save status" }).click();
  await expect(page.getByText("Marked scheduled.")).toBeVisible();
  await expect(page.getByText("Status changed from Contacted to Scheduled")).toBeVisible();
  await page.getByRole("textbox", { name: "Note" }).fill("Asked for Saturday");
  await page.getByRole("button", { name: "Save note" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Asked for Saturday" })).toBeVisible();
  // The list has the new status too.
  await page.getByRole("link", { name: "← Leads" }).click();
  await expect(page.getByRole("row").filter({ hasText: LEAD.name })).toContainText("Scheduled");
});

test("somebody else first: it isn't saved, and the page shows what is there", async ({ page }) => {
  await signInFully(page, OPS);
  await page.goto(ONE);
  await expect(page.getByRole("button", { name: "Save status" })).toBeVisible();
  await control("older-lead", { change: { id: LEAD.id, status: "booked" } });
  await page.getByRole("combobox", { name: "Change to" }).selectOption("Closed");
  await page.getByRole("button", { name: "Save status" }).click();
  await expect(page.getByText(/^Status not saved. Somebody else changed this first/)).toBeVisible();
  await expect(page.getByText("Status changed from Contacted to Scheduled")).toHaveCount(0);
  await expect(page.getByRole("listitem").filter({ hasText: "now" })).toContainText("Scheduled");
});

test("sales reveals, reads no answer or note, and changes nothing", async ({ page }) => {
  await signInFully(page, SALES);
  await page.goto(ONE);
  await expect(page.getByText("They wrote something more. Your role can't read it.")).toBeVisible();
  await expect(main(page).getByRole("button")).toHaveText(["Reveal", "Reveal"]);
  expect(await page.content()).not.toContain(LEAD.notes);
  await page.getByRole("button", { name: /^Reveal phone/ }).click();
  await expect(page.getByText(LEAD.phone, { exact: true })).toBeVisible();
});

test("switched off, an older request is a row again and its address is the list", async ({
  page,
}) => {
  await control("older-lead", { enabled: false });
  await signInFully(page, OPS);
  await page.goto(ONE);
  await expect(page.getByRole("table").getByText(LEAD.name)).toBeVisible();
  await expect(main(page).getByRole("link", { name: LEAD.name })).toHaveCount(0);
  await expect(main(page).getByText(/They are read-only/)).toBeVisible();
  expect((await requestLog()).some((r) => r.path.endsWith("/admin_legacy_lead"))).toBe(false);
});

test("not in the database yet, and no such request, each say so", async ({ page }) => {
  await signInFully(page, OPS);
  await page.goto("/leads?lead=older-99999");
  await expect(main(page).getByRole("alert")).toContainText("There's no such lead.");
  await control("older-lead", { mode: "missing" });
  await page.goto(ONE);
  await expect(main(page).getByRole("alert")).toContainText("Older requests can't be opened yet");
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`one older request, ${colorScheme}: axe, fits, 44 px targets`, async ({ page }) => {
    test.slow();
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await signInFully(page, OPS);
    for (const [width, height] of [
      [390, 844],
      [768, 1024],
      [1440, 900],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.goto(ONE);
      await expect(page.getByRole("region", { name: "Timeline" })).toBeVisible();
      await proof(page, `older-lead-${width}-${colorScheme}`);
      const { violations } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(violations.map((v) => `${width} ${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
      const layout = await page.evaluate(() => ({
        overflows: document.documentElement.scrollWidth > window.innerWidth,
        small: [...document.querySelectorAll("main a[href], main button, main select")]
          .map((el) => [el.textContent, el.getBoundingClientRect()] as const)
          .filter(([, b]) => b.width > 0 && (b.width < 44 || b.height < 44))
          .map(([text]) => text),
      }));
      expect(layout, String(width)).toEqual({ overflows: false, small: [] });
    }
  });
}
