import { gzipSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import { type CatalogueConfig, catalogueCheck } from "./catalogue";
import type { HandlerContext } from "./handlers";
import type { WorkerStore } from "./store";
import { untar } from "./untar";

const COMMIT = "a".repeat(40);
const CONFIG: CatalogueConfig = { repo: "made-up/data", token: "TOKEN-SECRET" };

/** A tar entry: a header block, then the content padded to a block. */
function entry(name: string, body: string, type = "0", prefix = ""): Buffer {
  const content = Buffer.from(body);
  const head = Buffer.alloc(512);
  head.write(name, 0, 100);
  head.write(content.length.toString(8).padStart(11, "0"), 124);
  head.write(type, 156);
  head.write(prefix, 345);
  return Buffer.concat([head, content, Buffer.alloc((512 - (content.length % 512)) % 512)]);
}
const tarball = (...entries: Buffer[]) => gzipSync(Buffer.concat([...entries, Buffer.alloc(1024)]));

const ROOT = "made-up-data-aaaaaaa/";
const brands = JSON.stringify({
  brands: [{ id: "lumora", name: "Lumora", models: [{ id: "vela", name: "Vela" }] }],
});
const good = () =>
  tarball(
    entry("pax_global_header", "52 comment=aaaa\n", "g"),
    entry(`${ROOT}backend/data/brands.json`, brands),
    entry(
      `${ROOT}backend/data/configs/lumora/vela.json`,
      '{"grades":[{"id":"s","label":"S","price":"1,000"}]}',
    ),
    entry(
      `${ROOT}import/answers.json`,
      '{"brands":{"lumora":{"configuratorMarket":"ZZ","markets":[{"code":"ZZ","currency":"ZZD","locale":"en-ZZ"}]}}}',
    ),
    entry(`${ROOT}backend/server.js`, "not data"),
  );

const EMPTY = Object.fromEntries(
  "brands markets models trims trimPrices vocabulary options optionPrices configs configuratorCars legacyIds"
    .split(" ")
    .map((k) => [k, []]),
);

function run(answer: (url: string) => Response | Promise<Response>, catalogue = CONFIG) {
  const stored: { id: string; result: Record<string, unknown> }[] = [];
  const fetcher = vi.fn(async (url: string | URL | Request, _init?: RequestInit) =>
    answer(String(url)),
  );
  const log = vi.fn();
  const store = {
    catalogueSnapshot: async () => ({ hash: "h1", snapshot: EMPTY }),
    storeCatalogueCheck: async (id: string, result: Record<string, unknown>) => {
      stored.push({ id, result });
      return "ready";
    },
  } as unknown as WorkerStore;
  const ctx = {
    store,
    log,
    catalogue,
    routing: { fetch: fetcher as unknown as typeof fetch, now: Date.now, timeoutMs: 1000 },
    jobId: "job",
    signal: new AbortController().signal,
  } as HandlerContext;
  return { done: catalogueCheck({ import_id: "check-1" }, ctx), stored, fetcher, log };
}
const github = (files: () => Buffer) => (url: string) =>
  new Response(url.includes("/commits/") ? COMMIT : (files() as unknown as BodyInit));

describe("catalogue-check", () => {
  it("reads one commit, plans, and stores the plan with its report", async () => {
    const { done, stored, fetcher, log } = run(github(good));
    await done;
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      "https://api.github.com/repos/made-up/data/commits/main",
      `https://api.github.com/repos/made-up/data/tarball/${COMMIT}`,
    ]);
    const [{ id, result }] = stored as [(typeof stored)[number]];
    expect(id).toBe("check-1");
    expect(result).toMatchObject({ source_commit: COMMIT, snapshot_hash: "h1" });
    expect(result.plan_name).toMatch(/^[0-9a-f]{12}$/);
    const plan = result.plan as { inserts: Record<string, Record<string, unknown>[]> };
    expect(plan.inserts.models?.map((m) => m.name_en)).toEqual(["Vela"]);
    // The answers beside the data were used.
    expect(plan.inserts.trim_prices?.map((p) => `${p.market_code} ${p.price_amount}`)).toEqual([
      "ZZ 1000",
    ]);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/Vela|Lumora|1000|TOKEN/);
  });

  it.each([
    ["not_connected", {}, () => new Response(COMMIT)],
    ["not_connected", { repo: "../../evil?x", token: "t" }, () => new Response(COMMIT)],
    ["source_refused", CONFIG, () => new Response("no", { status: 401 })],
    ["source_refused", CONFIG, () => new Response("no", { status: 404 })],
    [
      "source_invalid",
      CONFIG,
      github(() => tarball(entry(`${ROOT}backend/data/brands.json`, "{"))),
    ],
    ["source_invalid", CONFIG, github(() => tarball(entry(`${ROOT}README.md`, "hello")))],
  ])("stores %s as the answer, and doesn't fail the job", async (reason, config, answer) => {
    const { done, stored, log } = run(answer, config);
    await done;
    expect(stored).toEqual([{ id: "check-1", result: { reason } }]);
    expect(JSON.stringify(log.mock.calls)).not.toContain("TOKEN");
  });

  it.each([
    ["GitHub is down", () => new Response("", { status: 502 })],
    [
      "GitHub asks us to wait",
      () => new Response("", { status: 403, headers: { "x-ratelimit-remaining": "0" } }),
    ],
    ["the network fails", () => Promise.reject(new TypeError("fetch failed"))],
    ["the answer is no commit", () => new Response("<html>")],
  ])("fails the job, to be tried again, when %s", async (_, answer) => {
    const { done, stored } = run(answer);
    await expect(done).rejects.toThrow();
    expect(stored).toEqual([]);
  });
});

describe("untar", () => {
  const all = { keep: () => true, maxBytes: 1_000_000 };

  it("reads long names from either kind of header, and skips folders and links", async () => {
    const long = `${"d".repeat(120)}/file.json`;
    const files = await untar(
      tarball(
        entry(`${ROOT}dir/`, "", "5"),
        entry(`${ROOT}link.json`, "", "2"),
        entry("file.json", "one", "0", `${ROOT}prefix`),
        entry("x", `${`${ROOT}${long}`.length + 10} path=${ROOT}${long}\n`, "x"),
        entry("short.json", "two"),
        entry(`${ROOT}after.json`, "سيارة"),
      ),
      all,
    );
    expect(Object.fromEntries(files)).toEqual({
      "prefix/file.json": "one",
      [long]: "two",
      "after.json": "سيارة",
    });
  });

  it("stops at an archive that unpacks to too much, is cut short, or isn't one", async () => {
    const big = tarball(entry(`${ROOT}a.json`, "x".repeat(5000)));
    await expect(untar(big, { ...all, maxBytes: 2000 })).rejects.toThrow(/larger than/);
    const cut = gzipSync(entry(`${ROOT}a.json`, "x".repeat(5000)).subarray(0, 1024));
    await expect(untar(cut, all)).rejects.toThrow(/cut short/);
    await expect(untar(Buffer.from("hello"), all)).rejects.toThrow();
  });
});
