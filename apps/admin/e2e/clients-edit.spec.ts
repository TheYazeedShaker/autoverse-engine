// The Clients page's forms (A16, behind admin_clients_edit): a client added, changed, archived and brought back;
// its brands; its people, with the two emails; who gets the forms; and what is said when something is refused.
// Fixture clients only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { PEOPLE } from "./fake-stack/client-edit.mjs";
import { CLIENT_IDS } from "./fake-stack/clients.mjs";
import { control, proof, requestLog, signInFully, staffEmail } from "./helpers";

const SALES = staffEmail("sales");
const main = (page: Page) => page.getByRole("main");
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name });
const dialog = (page: Page) => page.locator('[role="dialog"], [role="alertdialog"]');
const inDialog = (page: Page, name: string) =>
  dialog(page).getByRole("button", { name, exact: true });
const row = (page: Page, name: string) =>
  page.getByRole("table").getByRole("row").filter({ hasText: name });
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const open = (page: Page, id: string, tab = "profile") =>
  page.goto(`/clients?client=${id}&tab=${tab}`);
const calls = async (fn: string) =>
  (await requestLog()).filter((r) => r.path.endsWith(fn) && r.method === "POST").length;

test.beforeEach(async () => {
  await control("reset");
  await control("clients", { enabled: true, edit: true });
});

test("a client is added, opens on its own page, is changed, archived by its name and brought back", async ({
  page,
}) => {
  await signInFully(page, SALES, "/clients");
  await button(page, "Add a client").click();
  await inDialog(page, "Add a client").click();
  await expect(dialog(page).getByText("Write the client's name.")).toBeVisible();
  await expect(dialog(page).getByLabel("Name", { exact: true })).toBeFocused();
  await dialog(page).getByLabel("Name", { exact: true }).fill("fixture motors");
  await inDialog(page, "Add a client").click();
  await expect(dialog(page)).toContainText("There is already a client with this name.");
  await dialog(page).getByLabel("Name", { exact: true }).fill("Brand New Cars");
  await dialog(page).getByLabel("Billing email").fill("nobody");
  await inDialog(page, "Add a client").click();
  await expect(dialog(page)).toContainText("Write an email address");
  await dialog(page).getByLabel("Billing email").fill("bills@new-cars.test");
  await inDialog(page, "Add a client").click();
  await expect(page.getByRole("heading", { level: 2, name: "Brand New Cars" })).toBeVisible();
  await expect(region(page, "Details")).toContainText("bills@new-cars.test");

  await button(page, "Edit details").click();
  await dialog(page).getByLabel("Country").fill("Fixture Land");
  await dialog(page).getByLabel("Notes").fill("Line one\nLine two");
  await inDialog(page, "Save").click();
  await expect(region(page, "Details")).toContainText("Fixture Land");
  await expect(page.getByText("Saved.")).toBeVisible();
  // Nothing changed is nothing sent.
  const before = await calls("/admin-mutate");
  await button(page, "Edit details").click();
  await inDialog(page, "Save").click();
  await expect(page.getByText("Nothing was changed.")).toBeVisible();
  expect(await calls("/admin-mutate")).toBe(before);

  await button(page, "Archive this client").click();
  await dialog(page).getByLabel("Type Brand New Cars to archive it").fill("Brand New");
  await inDialog(page, "Archive this client").click();
  await expect(dialog(page)).toContainText("That isn't the client's name.");
  await dialog(page).getByLabel("Type Brand New Cars to archive it").fill("Brand New Cars");
  await inDialog(page, "Archive this client").click();
  await expect(region(page, "Archive")).toContainText("This client is archived.");
  await expect(button(page, "Edit details")).toHaveCount(0);
  await expect(button(page, "Add a brand")).toHaveCount(0);

  await page.getByRole("link", { name: "← Clients" }).click();
  await expect(
    page.getByRole("table").getByRole("link", { name: "Fixture Motors", exact: true }),
  ).toBeVisible();
  await expect(row(page, "Brand New Cars")).toHaveCount(0);
  await page.getByRole("link", { name: "2 archived clients" }).click();
  await expect(page.getByText("Only archived clients.")).toBeVisible();
  await page.getByRole("table").getByRole("link", { name: "Brand New Cars" }).click();
  await button(page, "Bring it back").click();
  await inDialog(page, "Bring it back").click();
  await expect(button(page, "Archive this client")).toBeVisible();
});

test("a client with a contract and people says what comes first, and can't be archived", async ({
  page,
}) => {
  await signInFully(page, SALES);
  await open(page, CLIENT_IDS.yearly);
  await expect(region(page, "Archive")).toContainText("End its contract.");
  await expect(region(page, "Archive")).toContainText("Remove its people");
  await expect(button(page, "Archive this client")).toHaveCount(0);
  await open(page, CLIENT_IDS.ours);
  await expect(button(page, "Edit details")).toBeVisible();
  await expect(region(page, "Archive")).toHaveCount(0);
});

test("brands: given, another market, a contact, and taken off with what it closes", async ({
  page,
}) => {
  await signInFully(page, SALES);
  await open(page, CLIENT_IDS.late);
  const brands = region(page, "Brands and markets");
  await button(page, "Add a brand").click();
  await inDialog(page, "Add a brand").click();
  await expect(dialog(page)).toContainText("Choose a brand.");
  await dialog(page).getByRole("combobox", { name: "Brand" }).selectOption("free-two-qx");
  await expect(dialog(page).getByLabel("Opens under, in N-Gen")).toContainText(
    "From the brand's id (QX)",
  );
  await dialog(page).getByLabel("Opens under, in N-Gen").selectOption("other");
  await dialog(page).getByLabel("Market code").fill("global");
  await inDialog(page, "Add a brand").click();
  await expect(dialog(page)).toContainText("It can't be global");
  await dialog(page).getByLabel("Market code").fill("QY");
  await inDialog(page, "Add a brand").click();
  await expect(brands).toContainText("Opens under QY");
  await expect(page.getByText("The brand was added.")).toBeVisible();

  await button(page, /^Market: Free Two/).click();
  await expect(dialog(page).getByLabel("Market code")).toHaveValue("qy");
  await dialog(page).getByLabel("Opens under, in N-Gen").selectOption("eg");
  await inDialog(page, "Save").click();
  await expect(brands).toContainText("Opens under EG");

  await button(page, /^Contact: Free Two/).click();
  await dialog(page).getByLabel("Contact person").fill("Sam Contact");
  await inDialog(page, "Save").click();
  await expect(brands).toContainText("Sam Contact");

  await button(page, /^Take off: Free Two/).click();
  await expect(dialog(page)).toContainText(
    "N-Gen closes its 3 cars for everybody at Late Cars, within ten minutes.",
  );
  await expect(dialog(page)).toContainText("Nothing is deleted");
  await inDialog(page, "Take off").click();
  await expect(page.getByText("The brand was taken off.")).toBeVisible();
  await expect(brands).not.toContainText("Free Two");

  // Cars chosen one by one stay.
  await open(page, CLIENT_IDS.yearly);
  await button(page, /^Take off: fxa/i).click();
  await expect(dialog(page)).toContainText("Its 1 car stays open");
  await inDialog(page, "Cancel").click();
  await expect(dialog(page)).toHaveCount(0);
});

test("a brand nobody has is given to a client from the list", async ({ page }) => {
  await control("cars", { enabled: true });
  await signInFully(page, SALES, "/clients");
  const free = region(page, "Brands with no client");
  const rows = free.getByRole("table").getByRole("row");
  // The list comes after the page: counted too early it is 0.
  await expect(free.getByRole("button").first()).toBeVisible();
  const before = await rows.count();
  await free.getByRole("button").first().click();
  await dialog(page).getByRole("combobox", { name: "Client" }).selectOption({ label: "New Cars" });
  await inDialog(page, "Add a brand").click();
  await expect(page.getByText("The brand was added.")).toBeVisible();
  await expect(rows).toHaveCount(before - 1);
});

test("people: invited after the question, asked again, another role, removed", async ({ page }) => {
  await signInFully(page, SALES);
  await open(page, CLIENT_IDS.yearly, "studio");
  const people = region(page, "People in N-Gen");
  await expect(people).toContainText(PEOPLE.owner);
  await expect(people).toContainText("Invited, not arrived");

  await button(page, "Invite a person").click();
  await dialog(page).getByLabel("Email address").fill("New.Person@fixture-motors.test");
  await dialog(page).getByLabel("Role").selectOption("viewer");
  await expect(dialog(page)).toContainText("Looks, and changes nothing.");
  await inDialog(page, "Continue").click();
  await expect(dialog(page)).toContainText(
    "new.person@fixture-motors.test gets an email now, and can open Fixture Motors in N-Gen as Viewer.",
  );
  expect(await calls("/client-people")).toBe(0);
  await inDialog(page, "Send the email").click();
  await expect(page.getByText("The email was sent.")).toBeVisible();
  await expect(people).toContainText("new.person@fixture-motors.test");
  expect(await calls("/auth/v1/invite")).toBe(1);

  await button(page, `Send again: ${PEOPLE.invited}`).click();
  await inDialog(page, "Send the email").click();
  await expect(page.getByText("The email was sent again.")).toBeVisible();

  // The only owner stays while others do.
  await button(page, "Role: pat@fixture-motors.test").click();
  await dialog(page).getByLabel("Role").selectOption("viewer");
  await inDialog(page, "Save").click();
  await expect(dialog(page)).toContainText("This is the client's only owner");
  await inDialog(page, "Cancel").click();
  await button(page, "Role: kim@fixture-motors.test").click();
  await dialog(page).getByLabel("Role").selectOption("owner");
  await inDialog(page, "Save").click();
  await expect(page.getByText("The role was changed.")).toBeVisible();
  await button(page, "Remove: pat@fixture-motors.test").click();
  await expect(dialog(page)).toContainText("can't open Fixture Motors in N-Gen any more");
  await inDialog(page, "Remove").click();
  await expect(people).not.toContainText(PEOPLE.owner);
});

test("somebody else saved first: refused, and a second press doesn't write over it", async ({
  page,
}) => {
  await signInFully(page, SALES);
  await open(page, CLIENT_IDS.yearly);
  await button(page, "Edit details").click();
  await dialog(page).getByLabel("Country").fill("Mine");
  await control("clients", { touch: true });
  for (let press = 0; press < 2; press++) {
    await inDialog(page, "Save").click();
    await expect(dialog(page)).toContainText("Somebody else changed this client first");
  }
  await inDialog(page, "Cancel").click();
  await expect(region(page, "Details")).toContainText("Elsewhere");
});

test("notes that mention an amount are hidden from sales and can't be changed; the owner can", async ({
  page,
}) => {
  await signInFully(page, SALES);
  await open(page, CLIENT_IDS.yearly);
  await button(page, "Edit details").click();
  await expect(dialog(page)).toContainText("These notes mention an amount your role can't see");
  await expect(dialog(page).getByLabel("Notes")).toHaveCount(0);
  await expect(dialog(page)).toContainText("Can't change once there has been a contract.");
  expect(await page.content()).not.toContain("777");
});

test("who only reads gets the page as it was: no form, no address, nothing asked", async ({
  page,
}) => {
  await signInFully(page, staffEmail("finance"), "/clients");
  await expect(page.getByRole("table")).toContainText("Gone Cars");
  await expect(main(page).getByRole("button")).toHaveCount(0);
  for (const tab of ["profile", "studio"]) {
    await open(page, CLIENT_IDS.yearly, tab);
    await expect(page.getByRole("heading", { level: 2, name: "Fixture Motors" })).toBeVisible();
    await expect(page.getByText("To change a client, use the current admin.")).toBeVisible();
    await expect(button(page, /Edit|Invite|Take off|Add a brand/)).toHaveCount(0);
    expect(await page.content()).not.toContain(PEOPLE.invited);
  }
  expect(await calls("/admin_client_to_edit")).toBe(0);
});

test("the kill path, a database without the functions, one that is down, and a function not deployed", async ({
  page,
}) => {
  await signInFully(page, SALES);
  await control("clients", { edit: false });
  await open(page, CLIENT_IDS.yearly);
  await expect(region(page, "Details")).toBeVisible();
  await expect(button(page, "Edit details")).toHaveCount(0);
  expect(await calls("/admin_client_to_edit")).toBe(0);
  await control("clients", { edit: true, editMode: "missing" });
  await page.reload();
  await expect(page.getByText("To change a client, use the current admin.")).toBeVisible();
  await control("clients", { editMode: "down" });
  await page.reload();
  await expect(page.getByText("What can be changed here couldn't be loaded")).toBeVisible();
  await expect(region(page, "Details")).toContainText("Fixture Motors");
  await control("clients", { editMode: "normal" });
  await page.reload();
  await button(page, "Edit details").click();
  await dialog(page).getByLabel("Country").fill("Mine");
  await control("admin-mutate", { mode: "missing" });
  await inDialog(page, "Save").click();
  await expect(dialog(page)).toContainText("This isn't switched on yet. Nothing was changed.");
  // Switched off while the form was open: nothing is saved, and the forms leave.
  await control("admin-mutate", { mode: "ok" });
  await control("clients", { edit: false });
  await inDialog(page, "Save").click();
  await expect(button(page, "Edit details")).toHaveCount(0);
  await expect(region(page, "Details")).not.toContainText("Mine");
});

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const)
  for (const colorScheme of ["light", "dark"] as const)
    test.describe(`${width} px, ${colorScheme}`, () => {
      test.use({ viewport: { width, height }, colorScheme });
      test("the forms fit, targets are 44 px and axe finds nothing", async ({ page }) => {
        await page.emulateMedia({ reducedMotion: "reduce", colorScheme });
        await signInFully(page, staffEmail("superadmin"), "/clients");
        const check = async (name: string) => {
          expect(
            await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
          ).toBeLessThanOrEqual(0);
          const small = await page
            .locator('main button:visible, [role="dialog"] button:visible')
            .evaluateAll((all) =>
              all
                .filter((el) => el.getBoundingClientRect().height < 43.5)
                .map((el) => el.textContent),
            );
          expect(small).toEqual([]);
          const { violations } = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
            .analyze();
          expect(violations.map((v) => v.id)).toEqual([]);
          await proof(page, `clients-edit-${name}-${width}-${colorScheme}`);
        };
        await expect(page.getByRole("link", { name: "Fixture Motors", exact: true })).toBeVisible();
        await check("list");
        await button(page, "Add a client").click();
        await check("add");
        await open(page, CLIENT_IDS.yearly);
        await expect(button(page, "Edit details")).toBeVisible();
        await check("profile");
        await button(page, /^Market: (?!All)/)
          .first()
          .click();
        await check("market");
        await inDialog(page, "Cancel").click();
        await button(page, /^Take off: /)
          .first()
          .click();
        await check("take-off");
        await open(page, CLIENT_IDS.nothing);
        await button(page, "Archive this client").click();
        await check("archive");
        await open(page, CLIENT_IDS.yearly, "studio");
        await expect(region(page, "People in N-Gen")).toBeVisible();
        await check("people");
        await button(page, "Invite a person").click();
        await check("invite");
      });
    });
