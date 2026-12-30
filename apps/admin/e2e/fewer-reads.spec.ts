// What one page asks for, counted at the contract fake: a question one read can answer is asked once. The
// pages themselves, and what they show, are their own specs'. Made-up data only.
import { expect, test, type Page } from "@playwright/test";
import { control, requestLog, signInFully, staffEmail } from "./helpers";

const OWNER = staffEmail("superadmin");
const VELA = "/catalogue?car=ca400000-0000-4000-8000-000000000002";

/** How often each address was asked for while the page loaded. */
async function asked(page: Page, address: string): Promise<Record<string, number>> {
  const before = (await requestLog()).length;
  await page.goto(address);
  await page.waitForLoadState("networkidle");
  const counts: Record<string, number> = {};
  for (const { path } of (await requestLog()).slice(before)) {
    const name = path.replace("/rest/v1/rpc/", "");
    counts[name] = (counts[name] ?? 0) + 1;
  }
  return counts;
}

test.beforeEach(async () => {
  await control("reset");
  for (const on of ["overview", "leads-flag", "clients", "analytics", "brochures", "car-markets"])
    await control(on, { enabled: true });
  await control("cars", { enabled: true });
  await control("live", { distribution: true, protection: true });
});

for (const v2 of [false, true])
  test(`the ${v2 ? "new " : ""}Overview asks the configurator server once, and for no export`, async ({
    page,
  }) => {
    await control("overview", { enabled: true, v2 });
    await control("cars", { enabled: true, mode: "normal" });
    // Tech: both of the configurator server's answers are on its list.
    await signInFully(page, staffEmail("tech"), "/catalogue");
    const counts = await asked(page, "/");
    // The websites and the protection in one answer; both are on the page all the same.
    expect(counts["/api/internal/distribution-and-protection"]).toBe(1);
    await expect(page.getByRole("link", { name: /Websites? to check/ }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: /unprotected pictures/ }).first()).toBeVisible();
    expect(counts.admin_role_matrix).toBe(1);

    // Operations reads the leads: once, with no second read for an export the page doesn't offer.
    await page.context().clearCookies();
    await signInFully(page, staffEmail("ops"), "/catalogue");
    expect((await asked(page, "/")).admin_leads).toBe(1);
  });

test("the Leads page counts its export from the list's own read when the filters are the same", async ({
  page,
}) => {
  await signInFully(page, staffEmail("ops"), "/clients");
  // The export covers the list's own days, so without a type or a status one read answers both.
  expect((await asked(page, "/leads")).admin_leads).toBe(1);
  await expect(page.getByRole("button", { name: /^Export/ })).toBeVisible();
  const day = (back: number) => new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10);
  const counts = await asked(page, `/leads?from=${day(6)}&to=${day(0)}`);
  expect(counts.admin_leads).toBe(1);
  await expect(page.getByRole("button", { name: /^Export/ })).toBeVisible();
  // The list reads every status and filters them itself; the export asks for its own.
  expect((await asked(page, "/leads?status=new")).admin_leads).toBe(2);
});

test("a car's page reads its brochures once, and a page that needs one part asks for one", async ({
  page,
}) => {
  await signInFully(page, OWNER, "/clients");
  const car = await asked(page, VELA);
  expect(car.admin_brochures).toBe(1);
  expect(car["/api/internal/distribution-and-protection"]).toBe(1);
});

test("Clients takes a client's users from the plan limits, and reads its record only without them", async ({
  page,
}) => {
  await signInFully(page, OWNER, "/");
  const counts = await asked(page, "/clients");
  const rows = await page
    .getByRole("region", { name: "Clients", exact: true })
    .getByRole("row")
    .count();
  expect(rows).toBeGreaterThan(2);
  // One fewer than the clients listed: the one the limits count isn't read again.
  expect(counts.admin_client_limits).toBe(1);
  expect(counts.admin_client).toBe(rows - 2);
  await expect(page.getByRole("row").filter({ hasText: "Fixture Motors" })).toContainText("3");
});
