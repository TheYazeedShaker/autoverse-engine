// Where a brochure's page stands, what is offered for it, and what is made of the configurator server's answers.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { brochurePublishFake } from "../../../e2e/fake-stack/brochure-publish.mjs";
import { OPEN_LIST } from "../../../e2e/fake-stack/brochures.mjs";
import { stillOpen } from "../../../lib/brochures/offline";
import { changeLine } from "../../../lib/overview/words";
import { brochureHref, brochureHrefOf, draftHref, parseBrochure } from "../query";
import { PublishRequest, TakeDownRequest } from "./contract";
import { oneFailure, whyRefused } from "./copy";
import { draftLink, publishAsked, readDraft } from "./server";
import { Stored } from "./shape";
import { changedSince, momentOf, oneOf, priceWords, showsNow, sitePageOf } from "./view";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));

const SECRET = "fixture-secret-of-the-two-servers";
const SOURCE = { origin: "https://configurator.example.test", secret: SECRET };
const VELA = { brand: "lumora", market: "QX", model: "alpha-01" };
const K9 = { brand: "kestrane", market: "QX", model: "car-1" };
const open = OPEN_LIST.brochures;
const fake = brochurePublishFake({
  state: {},
  access: () => true,
  canExecute: () => true,
  roleOf: (claims) => String(claims),
  secret: SECRET,
  site: () => "https://brochures.example.test",
});
const log = vi.fn();
const asked = (ids: typeof VELA) => ({
  p_brand_id: ids.brand,
  p_market: ids.market,
  p_model_id: ids.model,
});
const stored = (ids: typeof VELA, role = "ops") =>
  Stored.parse(fake.rpc("admin_brochure", role, asked(ids)).body);

/** The configurator server as the fake answers it; null: the connection drops. */
function answer(path: string, init: RequestInit) {
  const said = fake.server(
    new URL(path).pathname,
    new Headers(init.headers).get("authorization") ?? "",
    JSON.parse(String(init.body)) as Record<string, unknown>,
  );
  if (!said) throw new TypeError("fetch failed");
  return Promise.resolve(Response.json(said.body, { status: said.status }));
}

beforeEach(() => {
  fake.reset();
  log.mockClear();
  vi.stubGlobal("fetch", vi.fn(answer));
});
afterEach(() => void vi.unstubAllGlobals());

const look = async (ids: typeof VELA, role = "ops") => {
  const site = sitePageOf(open, ids, ["kestrane-qx"]);
  return oneOf({
    ids,
    car: "Car",
    stored: stored(ids, role),
    answer: await readDraft(SOURCE, ids, log),
    site,
  });
};

describe("the address", () => {
  it("names one brochure, and anything else isn't one", () => {
    expect(brochureHref(VELA)).toBe("/brochures?brochure=lumora.QX.alpha-01");
    expect(draftHref(VELA)).toBe("/brochures/draft?brochure=lumora.QX.alpha-01");
    expect(parseBrochure("lumora.QX.alpha-01")).toEqual(VELA);
    for (const wrong of [
      "lumora.qx.alpha-01",
      "lumora.QX",
      "a.QX.b.c",
      "../x.QX.y",
      "",
      ["a.QX.b"],
    ])
      expect(parseBrochure(wrong)).toBeNull();
    expect(brochureHrefOf("lumora", null, "alpha-01")).toBeNull();
    expect(brochureHrefOf(null, "QX", "alpha-01")).toBeNull();
  });
});

describe("what shows", () => {
  it("is the published page, the site's own, or nothing", () => {
    const [site] = open;
    expect(showsNow("published", null)).toBe("published");
    expect(showsNow("offline", site)).toBe("offline");
    expect(showsNow("none", site)).toBe("earlier");
    expect(showsNow("earlier_page", null)).toBe("down");
    // The site couldn't be asked: nobody guesses.
    expect(showsNow("none", undefined)).toBe("unsure");
  });

  it("leaves out what was taken offline, by the address it had", () => {
    const off = { brand_key: "kestrane", market_code: "QX", page_model: "car-1" };
    expect(stillOpen(open, [{ ...off, page_brand: "kestrane-qx" }]).map((p) => p.brand)).toEqual([
      "solo-qy",
    ]);
    expect(stillOpen(open, [{ ...off, page_brand: "another" }])).toHaveLength(2);
  });
});

describe("what is offered", () => {
  it("to whoever may publish: the draft, and the way down", async () => {
    expect((await look(VELA)).may).toEqual({
      publish: true,
      putBack: true,
      offline: true,
      earlier: false,
    });
    // Live from the site's own file: it can be replaced, or taken offline by the brand in its address.
    const k9 = await look(K9);
    expect(k9.may).toEqual({ publish: true, putBack: true, offline: true, earlier: false });
    expect(k9.pageBrand).toBe("kestrane-qx");
    fake.rpc("admin_take_down_brochure", "ops", {
      ...asked(K9),
      p_offline: true,
      p_page_brand: k9.pageBrand,
      p_expected_updated_at: null,
    });
    expect((await look(K9)).may).toEqual({
      publish: true,
      putBack: true,
      offline: false,
      earlier: true,
    });
    // The brochure site goes by the exact id: under another spelling its own page would stay.
    const [page] = open.filter((p) => p.brand === "kestrane-qx");
    fake.reset();
    const spelled = oneOf({
      ids: K9,
      car: "Car",
      stored: stored(K9),
      answer: { kind: "off" },
      site: page ? { ...page, model: "car1" } : null,
    });
    expect(spelled.may.offline).toBe(false);
  });

  it("is nothing for who only prepares or reads", async () => {
    const none = { publish: false, putBack: false, offline: false, earlier: false };
    expect((await look(VELA, "marketing")).may).toEqual(none);
    expect((await look(VELA, "marketing")).needsAgreement).toBe(true);
  });

  it("is only the way down while publishing hasn't moved, or nobody answers", async () => {
    for (const server of ["not_moved", "off", "no_answer"] as const) {
      fake.setServer(server);
      expect((await look(VELA)).may, server).toEqual({
        publish: false,
        putBack: false,
        offline: true,
        earlier: false,
      });
    }
  });

  it("isn't to publish what isn't whole, and isn't a second publish at once", async () => {
    const other = { brand: "lumora", market: "QY", model: "car-2" };
    expect((await look(other)).may.publish).toBe(false);
    const vela = await look(VELA);
    fake.rpc("admin_request_brochure_publish", "ops", {
      ...asked(VELA),
      p_action: "publish",
      p_fingerprint: vela.fingerprint,
      p_agreed_by: "Somebody",
      p_expected_updated_at: vela.updatedAt,
    });
    expect((await look(VELA)).may).toMatchObject({ publish: false, putBack: false, offline: true });
    // Also where nothing shows yet: taking it offline is what stops the publish.
    const waiting = { action: "publish", asked_at: "2027-01-01T09:00:00Z", by: null } as const;
    const begun = { ...stored(other), under_way: waiting };
    const of = (from: Stored) =>
      oneOf({
        ids: other,
        car: "Car",
        stored: { ...from, page: { ...from.page, page_brand: "lumora-qy" } },
        answer: { kind: "off" },
        site: null,
      }).may.offline;
    expect([of(begun), of(stored(other))]).toEqual([true, false]);
  });
});

describe("the configurator server's answers", () => {
  const request = async () => {
    const vela = await look(VELA);
    const { body } = fake.rpc("admin_request_brochure_publish", "ops", {
      ...asked(VELA),
      p_action: "publish",
      p_fingerprint: vela.fingerprint,
      p_version: null,
      p_agreed_by: "Somebody",
      p_agreed_on: "2026-12-30",
      p_agreement_kept_at: "An email",
      p_expected_updated_at: vela.updatedAt,
    });
    return (body as { request_id: string }).request_id;
  };

  it("say what came of a publish", async () => {
    expect(await publishAsked(SOURCE, await request(), log)).toEqual({ outcome: "published" });
    expect(stored(VELA)).toMatchObject({ page: { state: "published" }, needs_agreement: false });
    const again = await request();
    fake.touch();
    expect(await publishAsked(SOURCE, again, log)).toEqual({
      outcome: "refused",
      code: "changed",
      reasons: [],
    });
    // Taken already, or never asked for.
    expect(await publishAsked(SOURCE, again, log)).toEqual({ outcome: "not_started" });
  });

  it("never turn silence into an answer", async () => {
    const id = await request();
    fake.setServer("drop");
    expect(await publishAsked(SOURCE, id, log)).toEqual({ outcome: "unknown" });
    vi.stubGlobal("fetch", () => Promise.resolve(Response.json({ ok: true })));
    expect(await publishAsked(SOURCE, id, log)).toEqual({ outcome: "unknown" });
    vi.stubGlobal("fetch", () =>
      Promise.resolve(Response.json({ error: "failed" }, { status: 500 })),
    );
    expect(await publishAsked(SOURCE, id, log)).toEqual({ outcome: "unknown" });
  });

  it("tell none from off and from a failure", async () => {
    expect(await readDraft(SOURCE, { ...VELA, model: "x" }, log)).toEqual({ kind: "none" });
    expect(await readDraft(null, VELA, log)).toEqual({ kind: "off" });
    expect(await readDraft({ ...SOURCE, secret: "another" }, VELA, log)).toEqual({ kind: "off" });
    fake.setServer("no_answer");
    expect(await readDraft(SOURCE, VELA, log)).toEqual({ kind: "failed" });
  });

  it("give a draft's link only to a secure address, and it is never logged", async () => {
    expect(await draftLink(SOURCE, VELA, log)).toMatch(/^https:\/\/brochures\.example\.test\//);
    for (const url of ["http://brochures.example.test/x", "javascript:alert(1)", "/x"]) {
      vi.stubGlobal("fetch", () => Promise.resolve(Response.json({ ok: true, url })));
      expect(await draftLink(SOURCE, VELA, log)).toBeNull();
    }
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/example|preview=|alert/);
  });
});

describe("the requests", () => {
  const publish = {
    ...VELA,
    action: "publish",
    fingerprint: "0123456789abcdef0123456789abcdef",
    version: null,
    agreed_by: null,
    agreed_on: null,
    agreement_kept_at: null,
    expected_updated_at: null,
  };
  it("name a page that was looked at, or a version, and never both", () => {
    const takes = (more: object) => PublishRequest.safeParse({ ...publish, ...more }).success;
    expect(takes({})).toBe(true);
    expect(takes({ fingerprint: null })).toBe(false);
    expect(takes({ version: 3 })).toBe(false);
    expect(takes({ action: "put_back", fingerprint: null, version: 3 })).toBe(true);
    expect(takes({ action: "put_back" })).toBe(false);
    expect(takes({ market: "qx" })).toBe(false);
    expect(takes({ agreed_by: "A" })).toBe(false);
    expect(takes({ extra: true })).toBe(false);
    const down = { ...VELA, offline: true, page_brand: null, expected_updated_at: null };
    expect(TakeDownRequest.safeParse(down).success).toBe(true);
    expect(TakeDownRequest.safeParse({ ...down, page_brand: "a/b" }).success).toBe(false);
  });
});

describe("the words", () => {
  it("say why it wasn't published, with the server's own reasons", () => {
    expect(whyRefused("not_whole", ["Pick a design."])).toBe(
      "It can't be published: Pick a design.",
    );
    expect(whyRefused("not_whole", [])).toBe(oneFailure.other);
    expect(whyRefused("changed", [])).toBe(oneFailure.codes.changed);
    expect(whyRefused("something_new", ["x"])).toBe(oneFailure.other);
  });

  it("have Cairo's time, and a price with its currency", () => {
    expect(momentOf("2026-12-31T22:30:00+00:00")).toBe("1 Jan 2027, 00:30");
    expect(priceWords(1_250_000, "QXD")).toBe("1,250,000 QXD");
    expect(priceWords(1, null)).toBe("1");
    expect(priceWords(null, "QXD")).toBe("No price");
  });

  it("say when the draft is newer than the page", async () => {
    const draft = await readDraft(SOURCE, VELA, log);
    expect(changedSince(stored(VELA), draft)).toBe("2026-12-28T09:00:00.000Z");
    expect(changedSince(stored(K9), draft)).toBeNull();
    expect(changedSince(stored(VELA), { kind: "off" })).toBeNull();
  });

  it("are in the change log for each thing that is done", () => {
    const line = (action: string) =>
      changeLine({
        action,
        area: "brochures",
        actor_name: "Fixture Ops",
        target: "lumora alpha-01 QX",
      } as Parameters<typeof changeLine>[0]);
    for (const action of ["published", "put_back", "earlier_page", "offline"])
      expect(line(`brochure.${action}`)).toMatchObject({
        what: expect.stringMatching(/brochure/) as string,
        where: "lumora alpha-01 QX",
      });
  });
});
