// "Continue with Google" follows the server's ADMIN_GOOGLE_SIGNIN, on the built admin: the main
// server runs with it "on", a second one on the same build without it (playwright.config.ts).
import { expect, test, type Page } from "@playwright/test";
import { ADMIN_NO_GOOGLE_PORT } from "../playwright.config";
import { control } from "./helpers";

const NO_GOOGLE = `http://localhost:${ADMIN_NO_GOOGLE_PORT}`;

test.beforeEach(async () => {
  await control("reset");
});

async function alternatives(page: Page) {
  const main = page.getByRole("main");
  return {
    google: main.getByRole("button", { name: "Continue with Google" }),
    or: main.getByText("or", { exact: true }),
    link: main.getByRole("link", { name: "Email me a sign-in link" }),
    submit: main.getByRole("button", { name: "Sign in", exact: true }),
  };
}

test("on: the Google button shows, under its 'or'", async ({ page }) => {
  await page.goto("/sign-in");
  const { google, or, link } = await alternatives(page);
  await expect(google).toBeVisible();
  await expect(or).toBeVisible();
  await expect(link).toBeVisible();
});

test("off: no Google button and no 'or'; the emailed link stays under the form", async ({
  page,
}) => {
  await page.goto(`${NO_GOOGLE}/sign-in`);
  const { google, or, link, submit } = await alternatives(page);
  await expect(link).toBeVisible();
  await expect(google).toHaveCount(0);
  await expect(or).toHaveCount(0);
  // Its place: below the Sign in button, the same width, the same secondary style as with Google on.
  const [submitBox, linkBox] = [await submit.boundingBox(), await link.boundingBox()];
  expect(linkBox!.y).toBeGreaterThan(submitBox!.y + submitBox!.height);
  expect(Math.round(linkBox!.width)).toBe(Math.round(submitBox!.width));
  const offStyle = await link.evaluate((el) => {
    const s = getComputedStyle(el);
    return [s.borderTopWidth, s.borderRadius, s.height, s.fontWeight].join(" ");
  });
  await page.goto("/sign-in");
  const onStyle = await (
    await alternatives(page)
  ).link.evaluate((el) => {
    const s = getComputedStyle(el);
    return [s.borderTopWidth, s.borderRadius, s.height, s.fontWeight].join(" ");
  });
  expect(offStyle).toBe(onStyle);
});
