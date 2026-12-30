import { expect, test, type Page } from "@playwright/test";
import { control, signInFully, staffEmail } from "./helpers";

// A filter is used as soon as it is chosen: no button. A moment is waited, so several choices are one
// question, the focus stays in the field, and half a date asks for nothing.

test.beforeEach(async () => {
  await control("reset");
  await control("leads-flag", { enabled: true });
  await control("changes-flag", { enabled: true });
});

const combo = (page: Page, name: string) => page.getByRole("combobox", { name, exact: true });
/** The pages asked for in the app, from now on. */
function asked(page: Page) {
  const all: string[] = [];
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.pathname === "/leads" && url.search.includes("status=")) all.push(url.search);
  });
  return all;
}

test("several choices are one question, and the focus and the choices stay", async ({ page }) => {
  await signInFully(page, staffEmail("superadmin"), "/leads");
  await expect(combo(page, "Status")).toBeVisible();
  await expect(page.getByRole("button", { name: "Show", exact: true })).toHaveCount(0);
  const requests = asked(page);
  await combo(page, "Wants").selectOption("test_drive");
  await combo(page, "Status").focus();
  await combo(page, "Status").selectOption("new");
  await expect(page).toHaveURL(/type=test_drive&status=new/);
  await expect(page.getByRole("main")).toHaveAttribute("aria-busy", "false");
  expect(new Set(requests.map((r) => r.replace(/&?_rsc=[^&]*/, ""))).size).toBe(1);
  await expect(combo(page, "Status")).toBeFocused();
  await expect(combo(page, "Wants")).toHaveValue("test_drive");

  // Back and Clear put the fields where the address is.
  await page.getByRole("link", { name: "Clear" }).click();
  await expect(page).toHaveURL(/\/leads$/);
  await expect(combo(page, "Status")).toHaveValue("");
  await page.goBack();
  await expect(combo(page, "Status")).toHaveValue("new");
});

test("one date alone asks for nothing; two do", async ({ page }) => {
  await signInFully(page, staffEmail("superadmin"), "/leads");
  await page.getByLabel("From").fill("2026-12-20");
  await page.waitForTimeout(1200);
  await expect(page).toHaveURL(/\/leads$/);
  await expect(page.getByLabel("From")).toHaveValue("2026-12-20");
  await page.getByLabel("To").fill("2026-12-28");
  await expect(page).toHaveURL(/from=2026-12-20&to=2026-12-28/);
});
