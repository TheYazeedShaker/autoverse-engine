// @vitest-environment node
// "Check now" asks addresses people typed, from the server: that it can't be led to a machine only the server
// can reach, and what counts as an answer. No network: the lookup and the request are given here.
import dns from "node:dns";
import { afterEach, describe, expect, it, vi } from "vitest";
import { answers, checkAll, isPublicAddress, publicLookup, type Reply } from "./check";

vi.mock("server-only", () => ({}));
afterEach(() => vi.restoreAllMocks());

describe("where it may connect", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "198.18.0.1",
    "224.0.0.1",
    "255.255.255.255",
    "::1",
    "::",
    "::ffff:127.0.0.1",
    "::ffff:8.8.8.8",
    "64:ff9b::7f00:1",
    "fe80::1",
    "fc00::1",
    "fd12::1",
    "2002:7f00:1::",
    "2001:db8::1",
    "ff02::1",
    "not an address",
    "",
  ])("not to %s", (address) => expect(isPublicAddress(address)).toBe(false));
  it.each(["8.8.8.8", "76.76.21.21", "172.15.0.1", "172.32.0.1", "2606:4700::1111"])(
    "to %s",
    (address) => expect(isPublicAddress(address)).toBe(true),
  );

  const looked = (addresses: string[], all: boolean) => {
    vi.spyOn(dns, "lookup").mockImplementation(((_h: string, _o: unknown, done: unknown) =>
      (done as (e: null, a: object[]) => void)(
        null,
        addresses.map((address) => ({ address, family: address.includes(":") ? 6 : 4 })),
      )) as never);
    return new Promise((resolve) =>
      publicLookup("a.example", { all }, (error, address, family) =>
        resolve(error ? error.message : [address, family]),
      ),
    );
  };

  it("uses the addresses it looked at, and refuses a name with even one that isn't public", async () => {
    expect(await looked(["8.8.8.8", "8.8.4.4"], false)).toEqual(["8.8.8.8", 4]);
    expect(await looked(["8.8.8.8"], true)).toEqual([
      [{ address: "8.8.8.8", family: 4 }],
      undefined,
    ]);
    for (const all of [true, false]) {
      expect(await looked(["8.8.8.8", "127.0.0.1"], all)).toBe("not a public address");
      expect(await looked([], all)).toBe("not a public address");
    }
  });
});

describe("what counts as an answer", () => {
  const asked: string[] = [];
  const site = (pages: Record<string, Partial<Reply>>) => async (url: URL) => {
    asked.push(url.href);
    const page = pages[url.href];
    if (!page) throw new Error("ECONNREFUSED");
    return { status: 200, location: null, ...page };
  };
  const at = "https://a.example/";

  it("a page, or the password page of one that needs it", async () => {
    expect(await answers(at, "open", site({ [at]: {} }))).toBe(true);
    for (const status of [401, 403]) {
      expect(await answers(at, "password", site({ [at]: { status } }))).toBe(true);
      expect(await answers(at, "open", site({ [at]: { status } }))).toBe(false);
    }
    for (const status of [404, 500, 503])
      expect(await answers(at, "password", site({ [at]: { status } })), `${status}`).toBe(false);
    expect(await answers(at, "open", site({}))).toBe(false);
  });

  it("follows a redirect only to another website, and not forever", async () => {
    const to = (location: string) => ({ status: 302, location });
    expect(await answers(at, "open", site({ [at]: to("/b"), [`${at}b`]: {} }))).toBe(true);
    asked.length = 0;
    for (const bad of [
      "http://a.example/",
      "https://127.0.0.1/",
      "https://[::1]/",
      "https://localhost/",
      "https://a.example:8443/",
      "https://user:pass@a.example/",
      "file:///etc/passwd",
    ])
      expect(await answers(at, "open", site({ [at]: to(bad) })), bad).toBe(false);
    expect(new Set(asked)).toEqual(new Set([at]));
    asked.length = 0;
    expect(await answers(at, "open", site({ [at]: to(at) }))).toBe(false);
    expect(asked).toHaveLength(4);
  });

  it("asks each link once, a few at a time", async () => {
    let [running, most] = [0, 0];
    const links = Array.from({ length: 20 }, (_, i) => ({
      url: `https://a.example/${i}`,
      access: "open" as const,
    }));
    const results = await checkAll(links, async () => {
      most = Math.max(most, ++running);
      await new Promise((r) => setTimeout(r, 1));
      running--;
      return { status: 200, location: null };
    });
    expect(new Set(results.map((r) => r.link.url)).size).toBe(20);
    expect(most).toBe(6);
  });
});
