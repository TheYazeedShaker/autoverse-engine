// What is offered for a website, how a typed one is read, and what is made of the configurator server's answer.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  answerLive,
  changeWebsites,
  LIVE_SECRET,
  resetWebsites,
} from "../../../e2e/fake-stack/live-facts.mjs";
import type { LiveSites } from "../../../lib/live/read";
import { stateOf } from "../model";
import { CHANGES, WebsiteRequest } from "./contract";
import { sitesCopy } from "./copy";
import { listsOf, offersFor, readWebsite, typedOffer, type SiteLists } from "./rules";
import { sendWebsite } from "./server";

vi.mock("server-only", () => ({}));

const AUTH = `Bearer ${LIVE_SECRET}`;
const live = () => answerLive("normal", AUTH, "sites").body.sites as LiveSites;
const lists = (more: Partial<SiteLists> = {}): SiteLists => ({ ...listsOf(live()), ...more });
const offered = (host: string, of = lists()) =>
  offersFor(
    host,
    stateOf(host, { ...live(), ...of, allowed: of.allowed.map((h) => ({ host: h, since: null })) }),
    of,
  ).map(({ change, website, was }) => [change, website, was.allowed, was.blocked]);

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
      for (const { change, website, was } of offersFor(host, stateOf(host, live()), lists())) {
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

  it("says what will happen, also where the allowed list isn't switched on", () => {
    const words = (change: string, of: SiteLists, host: string, opens = 0) => {
      const offer = offersFor(host, stateOf(host, live()), of, opens).find(
        (o) => o.change === change,
      );
      return offer ? sitesCopy.consequence(offer, of.enforced) : null;
    };
    expect(words("block", lists(), "kestrane.example.test", 280)).toMatch(
      /opened our cars 280 times/,
    );
    expect(words("block", lists(), "new.example.test", 0)).not.toMatch(/opened our cars/);
    expect(words("unblock", lists(), "worse.example.test")).toMatch(/until you allow it/);
    expect(
      words("unblock", lists({ allowed: ["worse.example.test"] }), "worse.example.test"),
    ).toMatch(/still on the allowed list/);
    const off = lists({ enforced: false });
    expect(words("stop_allowing", off, "kestrane.example.test")).toMatch(/Nothing changes/);
    expect(words("unblock", off, "worse.example.test")).toMatch(/can show our cars again/);
    for (const change of CHANGES) expect(sitesCopy.verbs[change]).toBeTruthy();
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
