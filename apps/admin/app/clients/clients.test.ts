import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { adminClient, adminClients, CLIENT_IDS } from "../../e2e/fake-stack/clients.mjs";
import { adminPlans } from "../../e2e/fake-stack/plans.mjs";
import { PlansDocument } from "../../lib/commercial/plans-read";
import { featureWords, money } from "../../lib/commercial/words";
import type { CarSide } from "../../lib/cars/directory";
import type { StaffArea } from "../../lib/auth/roles";
import { brandsOf, goTo, inMarket, unlinkedBrands, usedBy } from "./brands";
import { ClientRecord, ClientRows, readClient, readClients } from "./read";
import { byWhatEndsFirst, marketWords, seatWords, standing, toItem, tokenWords } from "./words";

const TODAY = "2026-12-29";
const none = { renews_on: null, ends_on: null, trial_ends_on: null };

describe("where a contract stands", () => {
  it.each([
    [{ ...none, status: null }, "No contract", null],
    [{ ...none, status: "trial" }, "On trial", "No end date"],
    [{ ...none, status: "trial", trial_ends_on: TODAY }, "On trial", "Ends today"],
    [
      { ...none, status: "trial", trial_ends_on: "2026-12-30" },
      "On trial",
      "Ends 30 Dec 2026, tomorrow",
    ],
    [
      { ...none, status: "trial", trial_ends_on: "2026-12-28" },
      "Trial over",
      "Its last day was 28 Dec 2026",
    ],
    [{ ...none, status: "active" }, "Running", "No end date"],
    [{ ...none, status: "active", renews_on: "2027-03-01" }, "Running", "Renews 1 Mar 2027"],
    [
      { ...none, status: "past_due", renews_on: "2026-12-01" },
      "Late paying",
      "Renewal was due 1 Dec 2026",
    ],
    [{ ...none, status: "active", ends_on: "2027-01-05" }, "Running", "Ends 5 Jan 2027, in 7 days"],
    [{ ...none, status: "active", ends_on: "2027-06-05" }, "Running", "Ends 5 Jun 2027"],
    [
      { ...none, status: "active", ends_on: "2026-12-01" },
      "Past its end",
      "Its last day was 1 Dec 2026",
    ],
    [{ ...none, status: "ended", ends_on: "2026-12-01" }, "Ended", "Its last day was 1 Dec 2026"],
    [{ ...none, status: "cancelled" }, "Cancelled", null],
  ] as const)("%o is %s", (dates, label, note) => {
    expect(standing(dates, TODAY)).toMatchObject({ label, note });
  });
});

const record = (id: string, role = "finance") => ClientRecord.parse(adminClient(role, id));

describe("a client's tokens", () => {
  it("are for the trial, once, when it has no end date, with or without a last day", () => {
    for (const id of [CLIENT_IDS.openTrial, CLIENT_IDS.openTrialDated])
      for (const cycle of ["monthly", "yearly"] as const) {
        const r = record(id);
        const words = tokenWords({
          ...r,
          subscription: { ...r.subscription!, billing_cycle: cycle },
        });
        expect(words.title).toBe("Tokens for the trial");
        const all = words.lines.join(" ");
        expect(all).toContain("given once");
        expect(all).not.toMatch(/month|year|again|reset/i);
      }
  });

  it("are for the trial when it has one, and say so if they start again before it ends", () => {
    const r = record(CLIENT_IDS.trial);
    expect(tokenWords(r).title).toBe("Tokens for the trial");
    expect(tokenWords(r).lines.join(" ")).toContain("until the trial's last day");
    const long = { ...r, subscription: { ...r.subscription!, trial_ends_on: "2099-01-01" } };
    expect(tokenWords(long).lines.join(" ")).toContain("The allowance starts again on");
  });

  it("are the month's or the year's on a running contract, with top-ups", () => {
    const r = record(CLIENT_IDS.yearly);
    expect(tokenWords(r)).toMatchObject({
      title: "Tokens this year",
      left: { left: "3,759.5", of: "5,000" },
    });
    const monthly = {
      ...r,
      subscription: { ...r.subscription!, billing_cycle: "monthly" as const },
    };
    expect(tokenWords(monthly).title).toBe("Tokens this month");
    expect(tokenWords(r).lines).toContain("8,000 more in top-ups.");
    const term = { ...r, subscription: { ...r.subscription!, ends_on: "2027-12-01" } };
    expect(tokenWords(term).lines.join(" ")).toContain("over its whole term");
  });

  it("say why there are none", () => {
    expect(tokenWords(record(CLIENT_IDS.left)).lines[0]).toContain("No contract is running");
    const late = record(CLIENT_IDS.late);
    expect(tokenWords(late).left).toBeNull();
    const noPlan = { ...late, subscription: { ...late.subscription!, plan_id: null } };
    expect(tokenWords(noPlan).lines[0]).toContain("no plan");
    const r = record(CLIENT_IDS.trial);
    const over = { ...r, credits: { ...r.credits, period_from: null, period_to: null } };
    expect(tokenWords(over).lines[0]).toContain("The trial is over");
  });
});

describe("the small words", () => {
  it("write amounts in their own currency, to the cent", () => {
    expect(money(10777, "USD")).toBe("$10,777");
    expect(money(866.6, "USD")).toBe("$866.60");
    expect(money(300.33, "EGP")).toBe("EGP 300.33");
    expect(money(0, "USD")).toBe("$0");
  });
  it("write seats, markets and plan values", () => {
    expect(seatWords({ allowed: 2, used: 3, active: 3, invited: 0 }).line).toContain("1 seat over");
    expect(seatWords({ allowed: null, used: 1, active: 1, invited: 0 }).line).toContain("No limit");
    expect([marketWords(null), marketWords("eg")]).toEqual(["Global (no market)", "EG"]);
    expect(featureWords("number", null)).toBe("No limit");
    expect(featureWords("choice", null)).toBe("—");
    expect(featureWords("flag", false)).toBe("No");
    expect(featureWords("number", undefined)).toBe("—");
  });
});

describe("the list", () => {
  const rows = (role: string) => ClientRows.parse(adminClients(role));
  it("shows an amount only when it was given, and a gap as a gap", () => {
    const plans = (role: string) =>
      rows(role).map((row) => toItem({ row, brands: [], users: null, used: 0, over: null }, TODAY));
    expect(plans("finance").map((i) => i.plan)).toContain("Growth · $950.84 a month");
    expect(plans("sales").some((i) => /\$|EGP|a month/.test(i.plan))).toBe(false);
    expect(plans("sales")[0]).toMatchObject({ users: "—", used: "0" });
  });
  it("reads the plans' document", () => {
    expect(PlansDocument.parse(adminPlans("ops")).plans[0]).toMatchObject({ price_monthly: null });
  });
});

describe("what ends first", () => {
  const base = ClientRows.parse(adminClients("finance"))[0]!;
  const row = (name: string, status: string | null, dates: Partial<typeof none> = {}) => ({
    row: { ...base, ...none, ...dates, name, subscription_status: status } as typeof base,
  });
  it("is on top: longest past, then soonest; far off, finished and open-ended are by name", () => {
    const rows = [
      row("F far", "active", { ends_on: "2027-12-01" } as object),
      row("E ended", "ended", { ends_on: "2026-12-28" } as object),
      row("D open", "trial"),
      row("C trial", "trial", { trial_ends_on: "2027-01-03", renews_on: "2026-01-01" } as object),
      row("B late", "past_due", { renews_on: "2026-12-01" } as object),
      row("A ends", "active", { ends_on: "2027-02-27", renews_on: "2026-12-30" } as object),
    ];
    const order = byWhatEndsFirst(rows, TODAY).map((r) => r.row.name[0]);
    expect(order.join("")).toBe("BCADEF");
  });
});

describe("a client's brands", () => {
  const side = (brandKey: string, market: string | null, slug: string | null): CarSide => ({
    id: `car-${slug}`,
    brandKey,
    modelKey: "one",
    markets: market === null ? [] : [market],
    brandName: `${brandKey} own`,
    modelName: "One",
    brand: slug === null ? null : { slug, name: slug.toUpperCase() },
  });
  const map = {
    state: "ok" as const,
    opens: true,
    cars: [],
    sides: [side("fxa", "QX", "fxa"), side("fxa-y", "QY", "fxa"), side("solo", null, "solo")],
  };
  const hidden = { state: "hidden" as const };
  const usage = [
    { brand_id: "fxa", model_id: "one", used: 5 },
    { brand_id: "fxa-y", model_id: "one", used: 2 },
    { brand_id: "other", model_id: "one", used: 90 },
  ];

  it("are one line when the configurator holds a brand once for each market", () => {
    expect(brandsOf(["fxa", "fxa-y", "un-known"], map, true)).toEqual([
      {
        name: "FXA",
        slug: "fxa",
        href: "/catalogue?brand=fxa",
        keys: ["fxa", "fxa-y"],
        markets: ["QX", "QY"],
        cars: 1,
      },
      { name: "Un Known", slug: null, href: null, keys: ["un-known"], markets: [], cars: null },
    ]);
  });

  it("put it in their markets, and in every one when none is known", () => {
    const of = (...ids: string[]) => brandsOf(ids, map, true);
    expect(inMarket(of("fxa"), "QX")).toBe(true);
    expect(inMarket(of("fxa"), "QY")).toBe(false);
    expect(inMarket(of("fxa", "solo"), "QY")).toBe(false);
    expect(inMarket(of("solo"), "QY")).toBe(true);
    expect(inMarket([], "QY")).toBe(true);
    expect(inMarket(brandsOf(["fxa"], hidden, false), "QY")).toBe(true);
  });

  it("are used in the market, or it isn't known", () => {
    const ids = ["fxa", "fxa-y"];
    expect([null, "QX", "QY"].map((m) => usedBy(ids, map, m, usage))).toEqual([7, 5, 2]);
    expect(usedBy(ids, hidden, null, usage)).toBe(7);
    expect(usedBy(ids, hidden, "QX", usage)).toBeNull();
    expect(usedBy(ids, map, null, null)).toBeNull();
  });

  it("nobody holds are listed for each market, most used first", () => {
    const free = (held: string[], market: string | null) =>
      unlinkedBrands(new Set(held), map, { linked: true, market, usage }).map((b) => b.key);
    expect(free([], null)).toEqual(["fxa", "fxa-y", "solo"]);
    expect(free(["fxa"], "QX")).toEqual(["solo"]);
    expect(free([], "QY")).toEqual(["fxa-y", "solo"]);
  });

  it("lead only to areas that are open", () => {
    const hrefs = (...open: StaffArea[]) =>
      goTo(brandsOf(["fxa", "fxa-y"], map, true), new Set(open)).map((l) => l.href);
    expect(hrefs("catalogue", "analytics", "leads", "distribution", "changes")).toEqual([
      "/catalogue?brand=fxa",
      "/analytics?brand=fxa",
      "/leads?brand=fxa",
      "/distribution?brand=fxa",
      "/changes?area=clients",
    ]);
    expect(hrefs("changes")).toEqual(["/changes?area=clients"]);
    expect(hrefs()).toEqual([]);
  });
});

describe("the reads", () => {
  const answering = (answer: unknown) => {
    const rpc = vi.fn(() => ({ retry: () => ({ abortSignal: async () => answer }) }));
    return { rpc, client: { rpc } as unknown as SupabaseClient };
  };
  it("ask once, by id, and give each refusal its kind, logging no id, name or message", async () => {
    const ok = answering({ data: adminClient("finance", CLIENT_IDS.yearly), error: null });
    const log = vi.fn();
    expect((await readClient(ok.client, CLIENT_IDS.yearly, log)).kind).toBe("ok");
    expect(ok.rpc).toHaveBeenCalledTimes(1);
    expect(ok.rpc).toHaveBeenCalledWith("admin_client", { p_org_id: CLIENT_IDS.yearly });
    for (const [code, kind] of [
      ["PGRST202", "missing"],
      ["42501", "refused"],
      ["PT404", "not_found"],
      ["XX000", "failed"],
    ]) {
      const no = answering({ data: null, error: { code, message: "Fixture Motors 777" } });
      expect((await readClient(no.client, CLIENT_IDS.yearly, log)).kind).toBe(kind);
    }
    const odd = answering({ data: [{ name: "Fixture Motors" }], error: null });
    expect((await readClients(odd.client, log)).kind).toBe("failed");
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/Fixture|777|46000000/);
  });
});
