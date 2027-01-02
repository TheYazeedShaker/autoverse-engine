// One brochure's own page (A26, D14) in a real browser, against the built admin and the contract fake with admin-mutate's
// own handler: publishing with the client's agreement, putting a version back, offline and back, the draft's link, what
// can go wrong, who may do what, the kill path, and axe with the layout at 390, 768 and 1440 px in both themes.
// Made-up cars only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { FAKE_URL } from "../playwright.config";
import { control, proof, requestLog, signInFully, staffEmail } from "./helpers";

const OPS = staffEmail("ops");
/** Published here before, from the current admin; its draft is newer. */
const VELA = "/brochures?brochure=lumora.QX.alpha-01";
/** Live from the brochure site's own files, and never published here. */
const K9 = "/brochures?brochure=kestrane.QX.car-1";
/** Started, and not whole. */
const VELA_QY = "/brochures?brochure=lumora.QY.car-2";
const main = (page: Page) => page.getByRole("main");
const panel = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const button = (page: Page, name: string) => main(page).getByRole("button", { name, exact: true });
const calls = async (path: string) =>
  (await requestLog()).filter((r) => r.path.endsWith(path)).length;
const open = async (page: Page, path: string, who = OPS) => {
  await page.context().clearCookies();
  await signInFully(page, who);
  await page.goto(path);
};
const agree = async (page: Page) => {
  const sure = page.getByRole("alertdialog");
  await sure.getByLabel("Who agreed at the client").fill("Fixture Person");
  await sure.getByLabel("On which day").fill("2026-12-30");
  await sure.getByLabel("Where the agreement is kept").fill("The email of that day");
};

test.beforeEach(async () => {
  await control("reset");
  await control("brochures", { enabled: true, publish: true });
});

test("from the list to a published page, with the client's agreement, and the older one put back", async ({
  page,
}) => {
  await open(page, "/brochures");
  await expect(main(page)).toContainText("Open a brochure's details to publish it");
  await page
    .getByRole("link", { name: /^Details of the .*brochure/ })
    .first()
    .waitFor();
  await page.goto(VELA);
  const now = panel(page, "The page");
  await expect(now).toContainText("Everybody can open it. Published 20 Dec 2026");
  await expect(now).toContainText("The draft was changed 28 Dec 2026");
  await expect(panel(page, "Before it goes out")).toContainText("Nothing stops it.");
  const buying = panel(page, "What it says about buying");
  await expect(buying).toContainText("“On sale in QX”");
  await expect(buying).toContainText("1,250,000 QXD");

  await button(page, "Publish the draft").click();
  const sure = page.getByRole("alertdialog");
  await expect(sure).toContainText(
    "The page will say: “On sale in QX”. Publish only if that is true",
  );
  await sure.getByRole("button", { name: "Publish it" }).click();
  await expect(sure.getByText("Fill this in.")).toHaveCount(3);
  expect(await calls("/rpc/admin_request_brochure_publish")).toBe(0);
  await agree(page);
  await sure.getByRole("button", { name: "Publish it" }).click();
  await expect(page.getByText(/^Published\. It can take a minute/)).toBeVisible();
  await expect(now).toContainText("The client agreed: Fixture Person, 30 Dec 2026.");
  await expect(now).not.toContainText("The draft was changed");
  const history = panel(page, "History");
  await expect(history.getByRole("listitem")).toHaveCount(2);
  await expect(history.getByRole("listitem").first()).toContainText("Shows now");

  // The agreement is asked once.
  await history.getByRole("button", { name: /^Put the version of 20 Dec 2026/ }).click();
  await expect(sure.getByRole("textbox")).toHaveCount(0);
  await sure.getByRole("button", { name: "Put it back" }).click();
  await expect(page.getByText(/^Put back\./)).toBeVisible();
  await expect(history.getByRole("listitem")).toHaveCount(3);
  await expect(history.getByRole("listitem").first()).toContainText("The version of 20 Dec 2026");
  expect(await calls("/api/internal/brochure/publish")).toBe(2);
});

test("offline, the list says so, and the earlier page can come back", async ({ page }) => {
  await open(page, K9);
  const now = panel(page, "The page");
  await expect(now).toContainText("the earlier brochure site's own page");
  await expect(button(page, "Back to the earlier page")).toHaveCount(0);
  await button(page, "Take it offline").click();
  const sure = page.getByRole("alertdialog");
  await expect(sure).toContainText("Nobody can open the page at its address any more");
  await sure.getByRole("button", { name: "Take it offline" }).click();
  await expect(page.getByText(/^Taken offline\./)).toBeVisible();
  await expect(now).toContainText("Nobody can open it. Taken offline");
  await expect(now.getByRole("link", { name: /^Open the page/ })).toHaveCount(0);

  await page.goto("/brochures?state=down");
  const row = page.getByRole("row").filter({ hasText: "QX" }).filter({ hasText: "Taken down" });
  await expect(row).toHaveCount(1);
  await expect(row.getByRole("link", { name: /^Open the/ })).toHaveCount(0);

  await page.goto(K9);
  await button(page, "Back to the earlier page").click();
  await sure.getByRole("button", { name: "Go back to it" }).click();
  await expect(page.getByText(/^The earlier page shows again\./)).toBeVisible();
  await expect(now).toContainText("the earlier brochure site's own page");
  // None of it needed the configurator server to publish anything.
  expect(await calls("/api/internal/brochure/publish")).toBe(0);
});

test("the draft opens by a link made for the press, and a failure says so", async ({ page }) => {
  await open(page, VELA);
  const draft = main(page).getByRole("link", { name: /^See the draft/ });
  const href = (await draft.getAttribute("href")) ?? "";
  const answer = await page.request.get(href, { maxRedirects: 0 });
  expect(answer.status()).toBe(303);
  expect(answer.headers()["location"]).toBe(`${FAKE_URL}/brands/fxa-qx/alpha-01?preview=fixture`);
  expect(answer.headers()["cache-control"]).toContain("no-store");
  expect(answer.headers()["referrer-policy"]).toBe("no-referrer");
  await control("brochures", { server: "no_draft" });
  await page.goto(href);
  await expect(main(page).getByRole("alert")).toContainText("The draft couldn't be opened.");
});

test("what was changed meanwhile isn't published, and a refusal says why", async ({ page }) => {
  await open(page, VELA);
  await button(page, "Publish the draft").click();
  await agree(page);
  const sure = page.getByRole("alertdialog");
  await control("brochures", { touch: true });
  await sure.getByRole("button", { name: "Publish it" }).click();
  await expect(sure.getByRole("alert")).toContainText("was changed since you opened this page");
  expect(await calls("/rpc/admin_request_brochure_publish")).toBe(0);
  await sure.getByRole("button", { name: "Cancel" }).click();

  await control("brochures", { server: "not_whole" });
  await button(page, "Publish the draft").click();
  await agree(page);
  await sure.getByRole("button", { name: "Publish it" }).click();
  await expect(sure.getByRole("alert")).toContainText(
    "It can't be published: Its design was retired.",
  );
});

test("no answer isn't taken for one: it waits, and taking it down stops it", async ({ page }) => {
  await control("brochures", { server: "drop" });
  await open(page, VELA);
  await button(page, "Publish the draft").click();
  await agree(page);
  const sure = page.getByRole("alertdialog");
  await sure.getByRole("button", { name: "Publish it" }).click();
  await expect(sure.getByRole("alert")).toContainText("Nobody can confirm yet");
  await sure.getByRole("button", { name: "Close" }).click();
  await expect(main(page).getByRole("status").filter({ hasText: "isn't finished" })).toBeVisible();
  await expect(main(page).getByRole("button", { name: /^(Publish|Put)/ })).toHaveCount(0);
  await button(page, "Take it offline").click();
  await sure.getByRole("button", { name: "Take it offline" }).click();
  await expect(panel(page, "The page")).toContainText("Taken offline");
  await expect(main(page)).not.toContainText("isn't finished");
  expect(await calls("/api/internal/brochure/publish")).toBe(1);
});

test("one that isn't whole says what is missing, and a wrong address that there is none", async ({
  page,
}) => {
  await open(page, VELA_QY);
  const check = panel(page, "Before it goes out");
  await expect(check).toContainText("It can't be published yet:");
  await expect(check.getByRole("listitem")).toHaveCount(2);
  await expect(main(page).getByRole("button")).toHaveCount(0);
  await page.goto("/brochures?brochure=lumora.QX.nothing");
  await expect(main(page).getByRole("alert")).toContainText("There is no such brochure.");
});

test("marketing and a viewer see it all and change nothing", async ({ page }) => {
  for (const role of ["marketing", "read_only"]) {
    await open(page, VELA, staffEmail(role));
    await expect(panel(page, "The page")).toContainText(
      "Only the owner and operations can publish",
    );
    await expect(main(page).getByRole("link", { name: /^See the draft/ })).toBeVisible();
    await expect(main(page).getByRole("button")).toHaveCount(0);
  }
});

test("until publishing has moved, and while that server is away, only the way down is here", async ({
  page,
}) => {
  await control("brochures", { server: "not_moved" });
  await open(page, VELA);
  await expect(main(page)).toContainText("Publishing is still done in the current admin.");
  await expect(button(page, "Publish the draft")).toHaveCount(0);
  await expect(button(page, "Take it offline")).toBeVisible();
  for (const [server, words] of [
    ["off", "isn't connected for this"],
    ["no_answer", "didn't answer"],
  ] as const) {
    await control("brochures", { server });
    await page.reload();
    await expect(panel(page, "Before it goes out")).toContainText(words);
    await expect(button(page, "Publish the draft")).toHaveCount(0);
    await expect(button(page, "Take it offline")).toBeVisible();
  }
});

test("the kill path: off, there is no page, no link to one, and no draft is asked for", async ({
  page,
}) => {
  await control("brochures", { publish: false });
  await open(page, VELA);
  await expect(page.getByRole("table")).toBeVisible();
  await expect(main(page)).toContainText("View only.");
  await expect(page.getByRole("link", { name: /^Details of/ })).toHaveCount(0);
  expect((await page.request.get("/brochures/draft?brochure=lumora.QX.alpha-01")).status()).toBe(
    404,
  );
  expect((await requestLog()).filter((r) => /admin_brochure$|internal\/b/.test(r.path))).toEqual(
    [],
  );
});

test("before its database part, and while it is down, the page says so", async ({ page }) => {
  await control("brochures", { pages: "missing" });
  await open(page, VELA);
  await expect(main(page).getByText(/waiting for an update/)).toBeVisible();
  await page.goto("/brochures");
  await expect(page.getByRole("row")).toHaveCount(9);
  await control("brochures", { pages: "down" });
  await page.goto(VELA);
  await expect(main(page).getByRole("alert")).toContainText("couldn't be loaded");
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`the page and each question, ${colorScheme}: fit, 44 px targets, axe finds nothing`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await control("brochures", { v2: true });
    await open(page, VELA);
    for (const [width, height] of [
      [390, 844],
      [768, 1024],
      [1440, 900],
    ] as const) {
      await page.setViewportSize({ width, height });
      for (const [shot, path, press] of [
        ["list", "/brochures", null],
        ["published", VELA, null],
        ["missing", VELA_QY, null],
        ["publish", VELA, "Publish the draft"],
        ["offline", K9, "Take it offline"],
      ] as const) {
        await page.goto(path);
        if (press) await button(page, press).click();
        else await expect(main(page).getByRole("heading").first()).toBeVisible();
        await proof(page, `brochure-page-${shot}-${colorScheme}-${width}`);
        const wide = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect.soft(wide, `${shot} ${width} overflows`).toBeLessThanOrEqual(0);
        const small = await page
          .locator("main :is(a, button, select, summary), [role$=dialog] :is(button, select)")
          .evaluateAll((all) =>
            all
              .map((el) => [el.textContent?.trim(), el.getBoundingClientRect()] as const)
              .filter(([, box]) => box.width > 0 && (box.height < 43.5 || box.width < 43.5))
              .map(([name]) => name),
          );
        expect.soft(small, `${shot} ${width} targets`).toEqual([]);
        const { violations } = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        expect
          .soft(
            violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`),
            `${shot} ${width}`,
          )
          .toEqual([]);
      }
    }
  });
}
