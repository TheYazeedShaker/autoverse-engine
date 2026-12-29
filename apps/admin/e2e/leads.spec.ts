// The Leads page (A9) in a real browser, against the built admin and the contract fake: the older
// leads for someone who may read them (filters, pages, masked), the refusals, the kill path, the
// loading, empty and error states, and axe, layout and reduced motion on them. Made-up people only
// (e2e/fake-stack/legacy-leads.mjs).
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { legacyLeads } from "./fake-stack/legacy-leads.mjs";
import { newLeads } from "./fake-stack/new-leads.mjs";
import { control, expectShell, proof, requestLog, signInFully, staffEmail } from "./helpers";

const SALES = staffEmail("sales");
const TOTAL = legacyLeads().length;
const OLDER = "/leads?tab=older";
const INBOX = "/leads?tab=inbox";
const READ = "/rest/v1/rpc/admin_legacy_leads";

const SCREENS = { phone: [390, 844], tablet: [768, 1024], desktop: [1440, 900] } as const;
const sized = (name: keyof typeof SCREENS) => {
  const [width, height] = SCREENS[name];
  return { width, height };
};

const tab = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Leads sections" }).getByRole("link", { name });
const showing = (page: Page, text: string) =>
  expect(page.getByRole("main").getByText(text, { exact: true })).toBeVisible();

const LEAD = newLeads()[0]!;
const LEADS_TOTAL = newLeads().length;
const OPS = staffEmail("ops");

/** Everything the browser is sent for the page: documents, in-app moves and the actions' answers. */
function recordBodies(page: Page): () => Promise<string> {
  const bodies: Promise<string>[] = [];
  page.on("response", (res) => {
    if (res.url().includes("/leads")) bodies.push(res.text().catch(() => ""));
  });
  return async () => (await Promise.all(bodies)).join("\n");
}

test.beforeEach(async () => {
  await control("reset");
  await control("leads-flag", { enabled: true });
});

test("the journey: sales reads the older leads, masked, filters them and turns the page", async ({
  page,
}) => {
  // Everything the browser is sent: pages, and the data of in-app moves.
  const bodies: Promise<string>[] = [];
  page.on("response", (res) => {
    if (res.url().includes("/leads")) bodies.push(res.text().catch(() => ""));
  });
  await signInFully(page, SALES);
  await page.goto(OLDER);
  await expectShell(page, "Fixture sales, Sales", "Leads");
  await expect(tab(page, "Older leads")).toHaveAttribute("aria-current", "page");
  await showing(page, `Showing 1–50 of ${TOTAL}`);
  const first = page.getByRole("row").nth(1);
  await expect(first).toContainText("Fixture Person 01");
  await expect(first).toContainText("+*******00");
  await expect(page.getByRole("main").getByText(/read-only and can't be exported/)).toBeVisible();
  await expect(page.getByRole("button", { name: /export|reveal/i })).toHaveCount(0);

  await page.getByRole("link", { name: "Older", exact: true }).click();
  await showing(page, `Showing 51–${TOTAL} of ${TOTAL}`);
  await expect(page).toHaveURL(/page=2/);
  await page.getByRole("link", { name: "Newer", exact: true }).click();
  await showing(page, `Showing 1–50 of ${TOTAL}`);

  await page.getByRole("textbox", { name: "Brand ID" }).fill("fixture-brand-b");
  await page.getByRole("button", { name: "Show" }).click();
  const ofB = legacyLeads().filter((l) => l.brand_id === "fixture-brand-b").length;
  await showing(page, `Showing 1–${ofB} of ${ofB}`);
  await expect(page).toHaveURL(/brand=fixture-brand-b/);
  await expect(page.getByRole("form", { name: "Older leads" })).toHaveCount(1);

  // A phone in the brand box never leaves the browser.
  const before = page.url();
  for (const phone of ["+999 100 200 300", "999100200300"]) {
    await page.getByRole("textbox", { name: "Brand ID" }).fill(phone);
    await page.getByRole("button", { name: "Show" }).click();
    expect(page.url()).toBe(before);
  }

  const sent = (await Promise.all(bodies)).join("\n");
  expect(sent).toContain("Fixture Person 01");
  for (const raw of legacyLeads()) {
    expect(sent).not.toContain(raw.phone);
    if (raw.email) expect(sent).not.toContain(raw.email);
    if (raw.notes) expect(sent).not.toContain(raw.notes);
  }
});

test("the chosen market doesn't filter older leads, and the page says why", async ({ page }) => {
  await signInFully(page, SALES);
  await page.goto(OLDER);
  await page.getByRole("button", { name: /^Market: / }).click();
  await page.getByRole("menuitemradio", { name: "QX" }).click();
  await expect(page.getByRole("main")).toHaveAttribute("data-market", "QX");
  await showing(page, `Showing 1–50 of ${TOTAL}`);
  await page.getByRole("button", { name: "About older leads and markets" }).click();
  await expect(page.getByRole("tooltip")).toContainText("Older leads carry no market");
});

test("a role without the leads area never opens the page or reads a lead", async ({ page }) => {
  await signInFully(page, staffEmail("finance"));
  await page.goto("/leads");
  await expect(page).toHaveURL(/\/no-access$/);
  expect((await requestLog()).filter((r) => r.path === READ)).toEqual([]);
});

test("the kill path: admin_leads off, the page is its one line and no lead is read", async ({
  page,
}) => {
  await signInFully(page, SALES);
  await page.goto(OLDER);
  await showing(page, `Showing 1–50 of ${TOTAL}`);
  const reads = async () => (await requestLog()).filter((r) => r.path === READ).length;
  const before = await reads();
  await control("leads-flag", { enabled: false });
  const total = (await requestLog()).filter((r) => r.path.includes("/rpc/admin_")).length;
  for (const path of [OLDER, INBOX, `${INBOX}&lead=${LEAD.id}`]) {
    await page.goto(path);
    await expect(page.getByText("Leads arrives in A9.")).toBeVisible();
    await expect(page.getByText(/Fixture (Person|Lead)/)).toHaveCount(0);
  }
  expect(await reads()).toBe(before);
  expect((await requestLog()).filter((r) => r.path.includes("/rpc/admin_"))).toHaveLength(total);
});

test("empty, bad filters, and a failed read that works when tried again", async ({ page }) => {
  await signInFully(page, SALES);
  await control("legacy-leads", { mode: "empty" });
  await page.goto(OLDER);
  await expect(page.getByText("No older leads in these dates.")).toBeVisible();

  await control("legacy-leads", { mode: "ok" });
  await page.goto("/leads?tab=older&from=2026-02-30&to=x&brand=a%20b");
  await expect(
    page.getByRole("status").filter({ hasText: "Those dates can't be used" }),
  ).toHaveText(
    "Those dates can't be used, so the last 90 days are shown. That isn't a brand ID, so every brand is shown.",
  );

  for (const mode of ["down", "unmasked"]) {
    await control("legacy-leads", { mode });
    await page.goto(OLDER);
    const alert = page.getByRole("main").getByRole("alert");
    await expect(alert).toContainText("Older leads couldn't be loaded.");
    await expect(page.getByText(/Fixture Person/)).toHaveCount(0);
    await control("legacy-leads", { mode: "ok" });
    await alert.getByRole("link", { name: "Try again" }).click();
    await showing(page, `Showing 1–50 of ${TOTAL}`);
  }
});

// ------------------------------------------------------------------ layout, axe, reduced motion
for (const name of ["phone", "tablet", "desktop"] as const) {
  test(`${name}: nothing scrolls sideways and every target is 44 px`, async ({ page }) => {
    await page.setViewportSize(sized(name));
    await signInFully(page, SALES);
    await page.goto(OLDER);
    await showing(page, `Showing 1–50 of ${TOTAL}`);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    ).toBe(false);
    const small = await page.locator("main a[href], main button, main input").evaluateAll((els) =>
      els
        .map((el) => ({ el, box: el.getBoundingClientRect() }))
        .filter(({ box }) => box.width > 0 && (box.width < 44 || box.height < 44))
        .map(({ el, box }) => `${el.textContent} ${box.width}x${box.height}`),
    );
    expect(small).toEqual([]);
    await proof(page, `leads-older-${name}-light`);
    await page.emulateMedia({ colorScheme: "dark" });
    await proof(page, `leads-older-${name}-dark`);
  });
}

const STATES: { name: string; mode: string; path: string; ready: string }[] = [
  { name: "older leads", mode: "ok", path: OLDER, ready: `Showing 1–50 of ${TOTAL}` },
  { name: "none", mode: "empty", path: OLDER, ready: "No older leads in these dates." },
  { name: "failed", mode: "down", path: OLDER, ready: "Older leads couldn't be loaded." },
];

for (const scheme of ["light", "dark"] as const) {
  for (const state of STATES) {
    test(`axe, ${scheme}: ${state.name}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await signInFully(page, SALES);
      await control("legacy-leads", { mode: state.mode });
      for (const size of ["desktop", "phone"] as const) {
        await page.setViewportSize(sized(size));
        await page.goto(state.path);
        await showing(page, state.ready);
        const { violations, passes } = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(passes.length, "axe ran its checks").toBeGreaterThan(10);
        expect(
          violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
        ).toEqual([]);
      }
    });
  }
}

test("reduced motion: nothing on the page moves", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signInFully(page, SALES);
  await page.goto(OLDER);
  await showing(page, `Showing 1–50 of ${TOTAL}`);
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

// ------------------------------------------------------------------ the inbox
test("the inbox: operations finds a lead, reveals the phone, notes and moves it on", async ({
  page,
}) => {
  const sent = recordBodies(page);
  await signInFully(page, OPS);
  await page.goto("/leads");
  await expect(tab(page, "Inbox")).toHaveAttribute("aria-current", "page");
  await showing(page, `Showing 1–50 of ${LEADS_TOTAL}`);
  await page.getByRole("link", { name: "Older", exact: true }).click();
  await showing(page, `Showing 51–${LEADS_TOTAL} of ${LEADS_TOTAL}`);

  await page.getByRole("combobox", { name: "Status" }).selectOption("new");
  await page.getByRole("button", { name: "Show" }).click();
  await expect(page).toHaveURL(/status=new/);
  const fresh = newLeads().filter((l) => l.status === "new").length;
  await showing(page, `Showing 1–${fresh} of ${fresh}`);

  await page.getByRole("link", { name: LEAD.full_name }).click();
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(LEAD.full_name);
  await expect(page.getByText("+*******00", { exact: true })).toBeVisible();
  // Until now nothing sent to the browser holds a stored phone or email.
  const before = await sent();
  expect(before).toContain(LEAD.full_name);
  for (const l of newLeads()) {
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
  await showing(page, `Showing 1–${fresh - 1} of ${fresh - 1}`);
  const audit = (await control("audit")) as { action: string; after: unknown }[];
  expect(audit.map((r) => [r.action, r.after])).toEqual([
    ["lead.reveal_phone", { field: "phone" }],
  ]);
});

test("the export says how many people first, and the file holds them", async ({ page }) => {
  await signInFully(page, OPS);
  await page.goto(`${INBOX}&type=quote`);
  const quotes = newLeads().filter((l) => l.type === "quote").length;
  await page.getByRole("button", { name: "Export CSV" }).click();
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
});

test("the inbox follows the top bar's market", async ({ page }) => {
  await signInFully(page, SALES);
  await page.goto(INBOX);
  await showing(page, `Showing 1–50 of ${LEADS_TOTAL}`);
  await page.getByRole("button", { name: /^Market: / }).click();
  await page.getByRole("menuitemradio", { name: "QX" }).click();
  const inQx = newLeads().filter((l) => l.market_code === "QX").length;
  await showing(page, `Showing 1–${inQx} of ${inQx}`);
});

test("sales reads the inbox and has nothing to press on a lead", async ({ page }) => {
  await signInFully(page, SALES);
  await page.goto(INBOX);
  await showing(page, `Showing 1–50 of ${LEADS_TOTAL}`);
  await expect(page.getByRole("button", { name: "Export CSV" })).toHaveCount(0);
  await page.goto(`${INBOX}&lead=${newLeads()[1]!.id}`);
  await expect(page.getByText("A note was added. Your role can't read it.")).toBeVisible();
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("textbox")).toHaveCount(0);
});

test("admin-mutate not deployed: the inbox reads, and a change says it wasn't saved", async ({
  page,
}) => {
  await control("admin-mutate", { mode: "missing" });
  await signInFully(page, OPS);
  await page.goto(`${INBOX}&lead=${LEAD.id}`);
  await page.getByRole("button", { name: "Mark contacted" }).click();
  await expect(page.getByText("Status not saved. This isn't switched on yet.")).toBeVisible();
  await page.getByRole("button", { name: /^Reveal phone/ }).click();
  await expect(page.getByText("Not shown. This isn't switched on yet.")).toBeVisible();
});

test("the inbox's other answers: no functions yet, none, failed, no such lead", async ({
  page,
}) => {
  await signInFully(page, SALES);
  await control("new-leads", { mode: "missing" });
  await page.goto(INBOX);
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(
    "New leads aren't shown here yet",
  );
  await page.getByRole("link", { name: "See older leads" }).click();
  await showing(page, `Showing 1–50 of ${TOTAL}`);
  for (const mode of ["down", "unmasked"]) {
    await control("new-leads", { mode });
    await page.goto(INBOX);
    const alert = page.getByRole("main").getByRole("alert");
    await expect(alert).toContainText("Leads couldn't be loaded.");
    await expect(page.getByText(/Fixture Lead/)).toHaveCount(0);
    await control("new-leads", { mode: "ok" });
    await alert.getByRole("link", { name: "Try again" }).click();
    await showing(page, `Showing 1–50 of ${LEADS_TOTAL}`);
  }
  await page.goto(`${INBOX}&lead=00000000-0000-4000-8000-00000000ffff`);
  await expect(page.getByText("There's no such lead.")).toBeVisible();
  await page.goto(`${INBOX}&from=2026-02-30&to=2026-03-01`);
  await expect(page.getByText(/Those dates can't be used/)).toBeVisible();
  await control("new-leads", { mode: "empty" });
  await page.goto(INBOX);
  await expect(page.getByText("No new leads yet.")).toBeVisible();
  await expect(page.getByText(/configurators are under Older leads/)).toBeVisible();
  await proof(page, "inbox-empty");
  await page.goto(`${INBOX}&type=quote`);
  await expect(page.getByText("No leads match these filters.")).toBeVisible();
});

const INBOX_SCREENS = [
  { name: "list", path: INBOX, ready: `Showing 1–50 of ${LEADS_TOTAL}` },
  { name: "lead", path: `${INBOX}&lead=${LEAD.id}`, ready: "Timeline" },
];
for (const scheme of ["light", "dark"] as const) {
  for (const screen of INBOX_SCREENS) {
    test(`the inbox's ${screen.name}, ${scheme}: axe, fits, 44 px targets, still`, async ({
      page,
    }) => {
      test.slow();
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await signInFully(page, OPS);
      for (const size of ["phone", "tablet", "desktop"] as const) {
        await page.setViewportSize(sized(size));
        await page.goto(screen.path);
        await showing(page, screen.ready);
        await proof(page, `inbox-${screen.name}-${size}-${scheme}`);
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
