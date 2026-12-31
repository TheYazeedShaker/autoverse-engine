// What is offered for a website, how a typed one is read, and what is made of the configurator server's answer.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  answerLive,
  changeWebsites,
  LIVE_SECRET,
  resetWebsites,
} from "../../../e2e/fake-stack/live-facts.mjs";
import type { LiveSites } from "../../../lib/live/read";
import { stateOf } from "../states";
import { WebsiteRequest, type Change } from "./contract";
import { sitesCopy } from "./copy";
import { listsOf, offersFor, readWebsite, typedOffer, type SiteLists } from "./rules";
import { sendWebsite } from "./server";

vi.mock("server-only", () => ({}));

const AUTH = `Bearer ${LIVE_SECRET}`;
const live = () => answerLive("normal", AUTH, "sites").body.sites as LiveSites;
const OPENS = {
  "www.kestrane.example.test": 280,
  "shop.kestrane.example.test": 20,
  "other.test": 7,
};
const lists = (more: Partial<SiteLists> = {}): SiteLists => ({
  ...listsOf(live(), OPENS),
  ...more,
});
const offers = (host: string, of = lists()) => offersFor(host, stateOf(host, of), of);
const offered = (host: string, of = lists()) =>
  offers(host, of).map(({ change, website, was }) => [change, website, was.allowed, was.blocked]);

beforeEach(() => void resetWebsites());

describe("what is offered", () => {
  it("is what changes something: by the website's own name, or the name on the list that covers it", () => {
    expect(offered("www.stranger.example.test")).toEqual([
      ["allow", "stranger.example.test", false, false],
      ["block", "stranger.example.test", false, false],
    ]);
    expect(offered("www.kestrane.example.test")).toEqual([
      ["block", "kestrane.example.test", true, false],
      ["stop_allowing", "kestrane.example.test", true, false],
    ]);
    // Only this shop is blocked; the website it is part of stays allowed.
    expect(offered("shop.kestrane.example.test")).toEqual([
      ["block", "shop.kestrane.example.test", false, false],
      ["stop_allowing", "kestrane.example.test", true, false],
    ]);
    expect(offered("www.copycat.example.test")).toEqual([
      ["unblock", "copycat.example.test", false, true],
    ]);
    expect(offered("studio.example.test")).toEqual([]);
    expect(offersFor("a.test", null, lists())).toEqual([]);
  });

  it("each one is a request the action takes and the server does", () => {
    for (const host of ["new.example.test", "kestrane.example.test", "worse.example.test"])
      for (const { change, website, was } of offers(host)) {
        const request = { change, website, was };
        expect(WebsiteRequest.safeParse(request).success).toBe(true);
        expect(changeWebsites("on", AUTH, { ...request, by: "x" })?.body).toEqual({
          ok: true,
          changed: true,
        });
        resetWebsites();
      }
    expect(WebsiteRequest.safeParse({ change: "delete", website: "a.test", was: {} }).success).toBe(
      false,
    );
  });

  it("never blocks a name that would take an allowed website under it along", () => {
    const of = lists({ allowed: ["cars.group.test"] });
    expect(offered("www.group.test", of)).toEqual([["allow", "group.test", false, false]]);
    expect(typedOffer("block", "group.test", of)).toEqual({ wrong: "covers" });
    expect(offered("cars.group.test", of)[0]).toEqual(["block", "cars.group.test", true, false]);
  });

  it("counts the opens of everything the change covers, not of one row", () => {
    expect(offers("shop.kestrane.example.test").map((o) => [o.change, o.opens])).toEqual([
      ["block", 20],
      ["stop_allowing", 300],
    ]);
    expect(offers("new.example.test")[1]?.opens).toBe(0);
    expect(offers("new.example.test", lists({ opens: null }))[1]?.opens).toBeNull();
  });

  it("says what will happen, also where another name still covers it", () => {
    const words = (change: Change, host: string, of = lists()) => {
      const offer = offers(host, of).find((o) => o.change === change);
      return offer ? sitesCopy.consequence(offer, of.enforced) : null;
    };
    expect(words("block", "kestrane.example.test")).toMatch(/opened our cars 300 times/);
    expect(words("block", "new.example.test")).toMatch(/hasn't opened our cars/);
    expect(words("block", "new.example.test", lists({ opens: null }))).toMatch(/couldn't be read/);
    expect(words("unblock", "worse.example.test")).toMatch(/until you allow it/);
    expect(
      words("unblock", "worse.example.test", lists({ allowed: ["worse.example.test"] })),
    ).toMatch(/still on the allowed list/);
    expect(
      words(
        "unblock",
        "www.worse.example.test",
        lists({ blocked: ["worse.example.test", "www.worse.example.test"] }),
      ),
    ).toMatch(/stays blocked/);
    expect(
      words("stop_allowing", "a.shop.test", lists({ allowed: ["shop.test", "a.shop.test"] })),
    ).toMatch(/nothing changes for visitors/);
    const off = lists({ enforced: false });
    expect(words("stop_allowing", "kestrane.example.test", off)).toMatch(/Nothing changes/);
    expect(words("unblock", "worse.example.test", off)).toMatch(/can show our cars again/);
  });
});

describe("a typed website", () => {
  it("is read as the configurator server reads it", () => {
    for (const typed of [
      "Shop.Test",
      " https://www.shop.test/cars?x=1#y ",
      "shop.test:443",
      "shop.test.",
    ])
      expect(readWebsite(typed), typed).toBe("shop.test");
    for (const typed of [
      "",
      "shop",
      "*.shop.test",
      "two words.test",
      "10.0.0.1",
      "-a.test",
      "[::1]",
    ])
      expect(readWebsite(typed), typed).toBeNull();
  });

  it("isn't sent when it is on that list, blocked, or covers one of our own", () => {
    const wrong = (change: "allow" | "block", typed: string) => {
      const said = typedOffer(change, typed, lists());
      return "wrong" in said ? said.wrong : said.offer.website;
    };
    expect(wrong("allow", "nonsense")).toBe("website");
    expect(wrong("allow", "shop.kestrane.example.test")).toBe("already");
    expect(wrong("allow", "worse.example.test")).toBe("blocked");
    expect(wrong("block", "worse.example.test")).toBe("already");
    expect(wrong("block", "example.test")).toBe("ours");
    expect(wrong("block", "www.kestrane.example.test")).toBe("kestrane.example.test");
  });
});

describe("the configurator server's answer", () => {
  afterEach(() => vi.unstubAllGlobals());
  const source = { origin: "https://configurator.example.test", secret: LIVE_SECRET };
  const request = {
    change: "block",
    website: "new.example.test",
    was: { allowed: false, blocked: false },
  } as const;

  it("is done, a no with its code, or not known: never a guess", async () => {
    const log = vi.fn();
    const says = async (status: number, body: unknown) => {
      vi.stubGlobal("fetch", async () => Response.json(body, { status }));
      return sendWebsite(source, request, "Made Up", log);
    };
    expect(await says(200, { ok: true, changed: false })).toEqual({ kind: "done" });
    expect(await says(409, { error: "changed" })).toEqual({ kind: "refused", code: "changed" });
    expect(await says(404, { error: "Not found" })).toEqual({ kind: "refused", code: "off" });
    expect(await says(500, { error: "failed" })).toEqual({ kind: "unknown" });
    expect(await says(200, {})).toEqual({ kind: "unknown" });
    vi.stubGlobal("fetch", async () => {
      throw new DOMException("late", "TimeoutError");
    });
    expect(await sendWebsite(source, request, "Made Up", log)).toEqual({ kind: "unknown" });
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/new\.example|Made Up|secret/);
  });

  it("is asked once, with the secret in the header only", async () => {
    const fetcher = vi.fn(async (_url: string, _init: RequestInit) =>
      Response.json({ ok: true, changed: true }),
    );
    vi.stubGlobal("fetch", fetcher);
    await sendWebsite(source, request, "Made Up", vi.fn());
    expect(fetcher).toHaveBeenCalledOnce();
    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(url).toBe(`${source.origin}/api/internal/site-lists`);
    expect(init).toMatchObject({ headers: { authorization: AUTH }, redirect: "error" });
    expect(JSON.parse(String(init?.body))).toEqual({ ...request, by: "Made Up" });
  });
});
