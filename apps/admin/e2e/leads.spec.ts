// The Leads page (A9) in a real browser, against the built admin and the contract fake: new and older
// leads in one list (filters, pages, masked), one new lead worked, the refusals, the kill path, the
// loading, empty and error states, and axe, layout and reduced motion on them. Made-up people only
// (e2e/fake-stack/legacy-leads.mjs and new-leads.mjs).
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { FIGURE_CAR_ID } from "./fake-stack/catalogue.mjs";
import { legacyLeads } from "./fake-stack/legacy-leads.mjs";
import { newLeads } from "./fake-stack/new-leads.mjs";
import { control, expectShell, proof, requestLog, signInFully, staffEmail } from "./helpers";

const SALES = staffEmail("sales");
const OPS = staffEmail("ops");
const READS = ["/rest/v1/rpc/admin_legacy_leads", "/rest/v1/rpc/admin_leads"];
const [NEW, OLDER] = [newLeads(), legacyLeads()];
const TOTAL = NEW.length + OLDER.length;
const LEAD = NEW[0]!;
const waitingIn = (rows: { status: string }[]) => rows.filter((l) => l.status === "new").length;
const WAITING = waitingIn(NEW) + waitingIn(OLDER);

const SCREENS = { phone: [390, 844], tablet: [768, 1024], desktop: [1440, 900] } as const;
const sized = (name: keyof typeof SCREENS) => {
  const [width, height] = SCREENS[name];
  return { width, height };
};

const showing = (page: Page, text: string) =>
  expect(page.getByRole("main").getByText(text, { exact: true })).toBeVisible();
const firstOf = (total: number) => `Showing 1–${Math.min(50, total)} of ${total}`;
const figure = (page: Page, label: string) =>
  page.getByRole("main").locator("dl").filter({ hasText: label });
const pick = async (page: Page, filter: string, option: string) => {
  await page.getByRole("combobox", { name: filter, exact: true }).selectOption(option);
  await page.getByRole("button", { name: "Show", exact: true }).click();
};
async function market(page: Page, code: string) {
  await page.getByRole("button", { name: /^Market: / }).click();
  await page.getByRole("menuitemradio", { name: code }).click();
  await expect(page.getByRole("main")).toHaveAttribute("data-market", code);
}

/** Everything the browser is sent for the page: documents, in-app moves and the actions' answers. */
function recordBodies(page: Page): () => Promise<string> {
  const bodies: Promise<string>[] = [];
  page.on("response", (res) => {
    if (res.url().includes("/leads")) bodies.push(res.text().catch(() => ""));
  });
  return async () => (await Promise.all(bodies)).join("\n");
}

/** The leads and the cars they are about: a third of the older ones in QX, a third in QY, a third unknown. */
async function withCars() {
  await control("cars", { enabled: true, mode: "figures" });
  await control("legacy-leads", { mode: "cars" });
  await control("new-leads", { mode: "cars" });
}

test.beforeEach(async () => {
  await control("reset");
  await control("leads-flag", { enabled: true });
});

test("sales: who waits first, then new and older leads in one list, masked", async ({ page }) => {
  const sent = recordBodies(page);
  await signInFully(page, SALES);
  await page.goto("/leads");
  await expectShell(page, "Fixture sales, Sales", "Leads");
  await showing(page, firstOf(TOTAL));
  await expect(figure(page, "Waiting for a first call")).toContainText(String(WAITING));
  await expect(figure(page, "Waiting for a first call")).toContainText("Oldest: 60 days");
  await expect(figure(page, "All leads")).toContainText(String(TOTAL));
  const main = page.getByRole("main");
  await expect(main.getByRole("link", { name: "Fixture Lead 01" })).toBeVisible();
  // An older lead is a row and nothing more.
  await expect(main.getByRole("table").getByText("Fixture Person 01")).toBeVisible();
  await expect(main.getByRole("link", { name: /Fixture Person/ })).toHaveCount(0);
  await expect(main.getByText(/kept no record of consent/)).toBeVisible();
  await expect(main.getByRole("button", { name: /export|reveal/i })).toHaveCount(0);

  await page.getByRole("link", { name: "Older", exact: true }).click();
  await showing(page, `Showing 51–100 of ${TOTAL}`);
  await expect(page).toHaveURL(/page=2/);
  await page.getByRole("link", { name: "Newer", exact: true }).click();
  await showing(page, firstOf(TOTAL));

  await page.getByRole("link", { name: `See the ${WAITING} waiting for a call` }).click();
  await showing(page, firstOf(WAITING));
  await expect(page).toHaveURL(/status=new/);
  await pick(page, "Wants", "Quote");
  await expect(page).toHaveURL(/type=quote/);
  const quotes =
    NEW.filter((l) => l.status === "new" && l.type === "quote").length +
    OLDER.filter((l) => l.status === "new" && l.kind !== "test_drive").length;
  await (quotes > 0
    ? showing(page, firstOf(quotes))
    : showing(page, "Nothing here for this market and these filters."));

  const all = await sent();
  expect(all).toContain("Fixture Person 01");
  for (const raw of [...NEW, ...OLDER]) {
    expect(all).not.toContain(raw.phone);
    if (raw.email) expect(all).not.toContain(raw.email);
  }
  for (const raw of OLDER) if (raw.notes) expect(all).not.toContain(raw.notes);
});

test("market, brand and car find both kinds, and each leads on to its car and client", async ({
  page,
}) => {
  await withCars();
  await control("clients", { enabled: true });
  await signInFully(page, SALES);
  await page.goto("/leads");
  await showing(page, firstOf(TOTAL));
  const third = OLDER.length / 3;
  await market(page, "QX");
  const newInQx = NEW.filter((l) => l.market_code === "QX").length;
  await showing(page, firstOf(newInQx + 2 * third));
  await expect(
    page
      .getByRole("table")
      .getByText(/Market not known/)
      .first(),
  ).toBeVisible();

  await pick(page, "Brand", "FXA QX");
  await expect(page).toHaveURL(/brand=/);
  await showing(page, firstOf(newInQx + third));
  const row = page.getByRole("row").nth(1);
  await expect(row.getByRole("link", { name: "Alpha One" })).toHaveAttribute(
    "href",
    `/catalogue?car=${FIGURE_CAR_ID}`,
  );
  await expect(row.getByRole("link", { name: "FXA QX" })).toHaveAttribute(
    "href",
    /^\/catalogue\?brand=/,
  );
  await expect(row.getByRole("link", { name: "Client: Fixture Motors" })).toHaveAttribute(
    "href",
    /^\/clients\?client=/,
  );
  await pick(page, "Car", "FXA QX Alpha One");
  await expect(page).toHaveURL(new RegExp(`car=${FIGURE_CAR_ID}`));
  await showing(page, firstOf(newInQx + third));

  // The two tabs' old addresses, with the configurator's own brand id.
  await page.goto("/leads?tab=older&brand=gone-brand");
  await showing(page, firstOf(third));
});

test("the Catalogue can't be read: older leads stay whatever the market, and it says so", async ({
  page,
}) => {
  await signInFully(page, SALES);
  await control("cars", { enabled: true, mode: "down" });
  await page.goto("/leads");
  await market(page, "QX");
  const newInQx = NEW.filter((l) => l.market_code === "QX").length;
  await showing(page, firstOf(newInQx + OLDER.length));
  await expect(page.getByText(/Older leads from every market are shown/)).toBeVisible();
});

test("a role without the leads area never opens the page or reads a lead", async ({ page }) => {
  await signInFully(page, staffEmail("finance"));
  await page.goto("/leads");
  await expect(page).toHaveURL(/\/no-access$/);
  expect((await requestLog()).filter((r) => READS.includes(r.path))).toEqual([]);
});

test("the kill path: admin_leads off, the page is its one line and no lead is read", async ({
  page,
}) => {
  await signInFully(page, SALES);
  await page.goto("/leads");
  await showing(page, firstOf(TOTAL));
  await control("leads-flag", { enabled: false });
  const reads = async () =>
    // The menu's own question (admin_role_matrix) is every page's.
    (await requestLog()).filter((r) => /\/rpc\/admin_(?!role_matrix$)/.test(r.path)).length;
  const before = await reads();
  for (const path of ["/leads", "/leads?tab=older", `/leads?lead=${LEAD.id}`]) {
    await page.goto(path);
    await expect(page.getByText("Leads arrives in A9.")).toBeVisible();
    await expect(page.getByText(/Fixture (Person|Lead)/)).toHaveCount(0);
  }
  expect(await reads()).toBe(before);
});

test("one source down, or not there yet: the other's leads, and it says so", async ({ page }) => {
  await signInFully(page, SALES);
  const main = page.getByRole("main");
  for (const [source, mode, words, left] of [
    ["legacy-leads", "down", /Older leads couldn't be loaded/, NEW.length],
    ["legacy-leads", "unmasked", /Older leads couldn't be loaded/, NEW.length],
    ["new-leads", "down", /New leads couldn't be loaded/, OLDER.length],
    ["new-leads", "unmasked", /New leads couldn't be loaded/, OLDER.length],
  ] as const) {
    await control(source, { mode });
    await page.goto("/leads");
    await showing(page, firstOf(left));
    await expect(main.getByRole("alert")).toContainText(words);
    await control(source, { mode: "ok" });
    await main.getByRole("alert").getByRole("link", { name: "Try again" }).click();
    await showing(page, firstOf(TOTAL));
  }
  await control("new-leads", { mode: "missing" });
  await page.goto("/leads");
  await showing(page, firstOf(OLDER.length));
  await expect(main.getByText(/New leads aren't shown here yet/)).toBeVisible();
  await expect(main.getByRole("alert")).toHaveCount(0);
  await page.goto(`/leads?lead=${LEAD.id}`);
  await expect(main.getByRole("alert")).toContainText("New leads aren't shown here yet.");
});

test("both down, none, no such lead, and filters that can't be used", async ({ page }) => {
  await signInFully(page, SALES);
  const main = page.getByRole("main");
  await control("legacy-leads", { mode: "down" });
  await control("new-leads", { mode: "down" });
  await page.goto("/leads");
  await expect(main.getByRole("alert")).toContainText("Leads couldn't be loaded.");
  await expect(page.getByText(/Fixture (Person|Lead)/)).toHaveCount(0);
  await control("legacy-leads", { mode: "ok" });
  await control("new-leads", { mode: "ok" });
  await main.getByRole("link", { name: "Try again" }).click();
  await showing(page, firstOf(TOTAL));

  await page.goto("/leads?lead=00000000-0000-4000-8000-00000000ffff");
  await expect(page.getByText("There's no such lead.")).toBeVisible();
  await page.goto("/leads?from=2026-02-30&to=x&brand=a%20b");
  await expect(page.getByText(/Those dates can't be used/)).toBeVisible();
  await expect(page.getByText(/That isn't a brand/)).toBeVisible();
  await showing(page, firstOf(TOTAL));

  await control("legacy-leads", { mode: "empty" });
  await control("new-leads", { mode: "empty" });
  await page.goto("/leads");
  await showing(page, "No leads yet.");
  await proof(page, "leads-empty");
  await page.goto("/leads?type=quote");
  await showing(page, "Nothing here for this market and these filters.");
});

test("reduced motion: nothing on the page moves", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signInFully(page, SALES);
  await page.goto("/leads");
  await showing(page, firstOf(TOTAL));
  const moving = await page.evaluate(() =>
    [...document.querySelectorAll("*")]
      .filter((el) => {
        const s = getComputedStyle(el);
        const lasts = (value: string) => value.split(",").some((d) => parseFloat(d) > 0);
        return (
          (s.transitionProperty !== "none" && lasts(s.transitionDuration)) ||
          (s.animationName !== "none" && lasts(s.animationDuration))
        );
      })
      .map((el) => el.outerHTML.slice(0, 80)),
  );
  expect(moving).toEqual([]);
});

// ------------------------------------------------------------------ one new lead
test("operations finds a lead, reveals the phone, notes and moves it on", async ({ page }) => {
  const sent = recordBodies(page);
  await signInFully(page, OPS);
  await page.goto("/leads");
  await showing(page, firstOf(TOTAL));
  await pick(page, "Status", "Waiting for a call");
  await expect(page).toHaveURL(/status=new/);
  await showing(page, firstOf(WAITING));

  await page.getByRole("link", { name: LEAD.full_name }).click();
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(LEAD.full_name);
  await expect(page.getByText("+*******00", { exact: true })).toBeVisible();
  // Until now nothing sent to the browser holds a stored phone or email.
  const before = await sent();
  expect(before).toContain(LEAD.full_name);
  for (const l of NEW) {
    expect(before).not.toContain(l.phone);
    if (l.email) expect(before).not.toContain(l.email);
  }

  await page.getByRole("button", { name: /^Reveal phone/ }).click();
  await expect(page.getByText(LEAD.phone, { exact: true })).toBeVisible();
  expect(page.url()).not.toContain("999");
  await page.getByRole("button", { name: "Hide phone" }).click();
  await expect(page.getByText(LEAD.phone)).toHaveCount(0);

  await page.getByRole("textbox", { name: "Note" }).fill("Asked for Saturday");
  await page.getByRole("button", { name: "Save note" }).click();
  await expect(page.getByText("Note saved.")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Asked for Saturday" })).toBeVisible();
  await page.getByRole("button", { name: "Mark contacted" }).click();
  await expect(page.getByText("Marked contacted.")).toBeVisible();
  await expect(page.getByText("Status changed from New to Contacted")).toBeVisible();
  await expect(page.getByRole("button", { name: "Mark contacted" })).toHaveCount(0);

  // Back to the list as it was filtered; the lead has left it.
  await page.getByRole("link", { name: "← Leads" }).click();
  await showing(page, firstOf(WAITING - 1));
  const audit = (await control("audit")) as { action: string; after: unknown }[];
  expect(audit.map((r) => [r.action, r.after])).toEqual([
    ["lead.reveal_phone", { field: "phone" }],
  ]);
});

test("the export says how many people first, and the file holds them", async ({ page }) => {
  await signInFully(page, OPS);
  await page.goto("/leads?type=quote");
  const quotes = NEW.filter((l) => l.type === "quote").length;
  await page.getByRole("button", { name: "Export new leads" }).click();
  await expect(page.getByText(`details of ${quotes} people, in ${quotes} leads`)).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: `Export ${quotes} people` }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^leads-.*[.]csv$/);
  const chunks: Buffer[] = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk as Buffer);
  const csv = Buffer.concat(chunks).toString("utf8");
  expect(csv.trim().split("\r\n")).toHaveLength(quotes + 1);
  await expect(page.getByText(`Exported ${quotes} people.`, { exact: false })).toBeVisible();
  // It can't follow a brand, so it isn't offered for one.
  await page.goto("/leads?brand=fixture-brand");
  await expect(page.getByText(/The export can't follow a brand or a car/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Export new leads" })).toHaveCount(0);
});

test("sales reveals a phone or email on a lead, and can do nothing else to it", async ({
  page,
}) => {
  await signInFully(page, SALES);
  await page.goto(`/leads?lead=${NEW[1]!.id}`);
  await expect(page.getByText("A note was added. Your role can't read it.")).toBeVisible();
  const buttons = page.getByRole("main").getByRole("button");
  await expect(buttons).toHaveText(["Reveal", "Reveal"]);
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await expect(page.getByRole("combobox")).toHaveCount(0);
  await page.getByRole("button", { name: /^Reveal phone/ }).click();
  await expect(page.getByText(NEW[1]!.phone)).toBeVisible();
});

test("until the database lets sales reveal, there is nothing to press", async ({ page }) => {
  await control("new-leads", { mode: "no-reveal" });
  await signInFully(page, SALES);
  await page.goto(`/leads?lead=${NEW[1]!.id}`);
  await expect(page.getByText("A note was added. Your role can't read it.")).toBeVisible();
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
});

test("admin-mutate not deployed: the lead reads, and a change says it wasn't saved", async ({
  page,
}) => {
  await control("admin-mutate", { mode: "missing" });
  await signInFully(page, OPS);
  await page.goto(`/leads?lead=${LEAD.id}`);
  await page.getByRole("button", { name: "Mark contacted" }).click();
  await expect(page.getByText("Status not saved. This isn't switched on yet.")).toBeVisible();
  await page.getByRole("button", { name: /^Reveal phone/ }).click();
  await expect(page.getByText("Not shown. This isn't switched on yet.")).toBeVisible();
});

const PAGES = [
  { name: "list", path: "/leads", ready: firstOf(TOTAL) },
  { name: "lead", path: `/leads?lead=${LEAD.id}`, ready: "Timeline" },
];
for (const scheme of ["light", "dark"] as const) {
  for (const screen of PAGES) {
    test(`the ${screen.name}, ${scheme}: axe, fits, 44 px targets, still`, async ({ page }) => {
      test.slow();
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await withCars();
      await control("clients", { enabled: true });
      await signInFully(page, OPS);
      for (const size of ["phone", "tablet", "desktop"] as const) {
        await page.setViewportSize(sized(size));
        await page.goto(screen.path);
        await showing(page, screen.ready);
        await proof(page, `leads-${screen.name}-${size}-${scheme}`);
        const { violations } = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(violations.map((v) => `${size} ${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
        const problems = await page.evaluate(() => {
          const lasts = (v: string) => v.split(",").some((d) => parseFloat(d) > 0);
          const small = [
            ...document.querySelectorAll(
              "main a[href], main button, main input:not([type=hidden]), main select, main textarea",
            ),
          ]
            .map((el) => [el.textContent, el.getBoundingClientRect()] as const)
            .filter(([, b]) => b.width > 0 && (b.width < 44 || b.height < 44))
            .map(([text, b]) => `${text} ${b.width}x${b.height}`);
          const moving = [...document.querySelectorAll("*")]
            .map((el) => getComputedStyle(el))
            .filter((s) => s.transitionProperty !== "none" && lasts(s.transitionDuration));
          return [
            ...small,
            ...(moving.length > 0 ? ["something moves"] : []),
            ...(document.documentElement.scrollWidth > window.innerWidth ? ["overflows"] : []),
          ];
        });
        expect(problems, size).toEqual([]);
      }
    });
  }
}
