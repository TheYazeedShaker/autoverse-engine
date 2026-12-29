// @vitest-environment node
// The cars' small pictures: their names and addresses, the frame they are made from, the picture itself, and
// the private bucket with the real Storage client against the contract fake.
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { noisyPng, SERVER_SECRET, smallPng } from "../../e2e/fake-stack/car-pictures.mjs";
import { ROLE_ORDER, staffEmail } from "../../e2e/fake-stack/fixtures.mjs";
import { mayAccess, readRoleMatrix } from "../../e2e/fake-stack/role-matrix.mjs";
import { createFakeStack, type FakeStack } from "../../e2e/fake-stack/server.mjs";
import * as session from "../../e2e/fake-stack/session";
import { picturesCopy } from "./copy";
import { fetchFrame, frameSource, toPicture } from "./make";
import { pictureName, pictureUrl } from "./names";
import { listPictures, readPicture, savePicture } from "./store";

vi.mock("server-only", () => ({}));

const COOKIE = "sb-fixture-auth-token";
const NAME = "fxa.alpha-01.webp";
let stack: FakeStack;
let url: string;
beforeAll(async () => {
  stack = createFakeStack();
  url = await stack.listen(0);
});
afterAll(() => stack.close());
beforeEach(() => session.control(url, "reset"));
const source = () => ({ origin: url, secret: SERVER_SECRET });
const as = async (role: string) =>
  session.sessionClient(url, await session.signInWithTotp(url, staffEmail(role), COOKIE), COOKIE);

describe("the address", () => {
  it("is made of the car's two ids and changes when the picture does", () => {
    const pictures = new Map([[NAME, "abc"]]);
    expect(pictureUrl(pictures, "fxa", "alpha-01")).toBe(
      "/catalogue/picture?brand=fxa&model=alpha-01&v=abc",
    );
    expect(pictureUrl(pictures, "fxa", "alpha-02")).toBeNull();
  });

  it("takes no id that could name another file", () => {
    for (const bad of ["", "a.b", "../x", "a/b", "a b", "x".repeat(65)])
      expect([pictureName(bad, "ok"), pictureName("ok", bad)]).toEqual([null, null]);
  });
});

describe("the settings", () => {
  const env = (more: Record<string, string>) => frameSource(more as unknown as NodeJS.ProcessEnv);
  it("need a real secret and an https address, and a test's own machine only as 127.0.0.1", () => {
    const both = {
      ADMIN_SERVER_SECRET: SERVER_SECRET,
      ADMIN_CONFIGURATOR_URL: "https://c.example",
    };
    expect(env(both)).toEqual({ origin: "https://c.example", secret: SERVER_SECRET });
    expect(env({ ...both, ADMIN_SERVER_SECRET: "short" })).toBeNull();
    expect(env({ ...both, ADMIN_CONFIGURATOR_URL: "http://c.example" })).toBeNull();
    expect(env({ ...both, ADMIN_SERVER_HOST: "http://elsewhere.example:80" })?.origin).toBe(
      "https://c.example",
    );
  });
});

describe("making one", () => {
  it("turns the first view into a small WebP of the same shape", async () => {
    const got = await fetchFrame(source(), "fxa", "alpha-01");
    if (!("frame" in got)) throw new Error("no frame");
    const picture = await toPicture(got.frame);
    const about = await sharp(picture ?? Buffer.alloc(0)).metadata();
    expect([about.format, about.width, about.height]).toEqual(["webp", 640, 360]);
    expect(about.exif).toBeUndefined();
    expect(picture?.length).toBeLessThan(200 * 1024);
  });

  it("never enlarges, and keeps the noisiest picture under the bucket's limit", async () => {
    const small = await toPicture(await smallPng());
    expect((await sharp(small ?? undefined).metadata()).width).toBe(300);
    const kept = await toPicture(await noisyPng());
    expect(kept === null || kept.length <= 200 * 1024).toBe(true);
  });

  it("says why there is none, once, without the secret", async () => {
    const ask = (brand: string, model: string, secret = SERVER_SECRET) =>
      fetchFrame({ origin: url, secret }, brand, model);
    expect(await ask("fixture-one", "m2")).toMatchObject({ result: "none" });
    expect(await ask("nobody", "x")).toMatchObject({ result: "none" });
    expect(await ask("fxa", "alpha-01", "wrong")).toMatchObject({ result: "not_connected" });
    await session.control(url, "car-pictures", { frames: "busy" });
    expect(await ask("fxa", "alpha-01")).toMatchObject({ result: "busy" });
    await session.control(url, "car-pictures", { frames: "down" });
    const from = stack.state.log.length;
    const down = await ask("fxa", "alpha-01");
    expect(down).toEqual({ result: "failed", reason: "http_502" });
    expect(stack.state.log.slice(from)).toHaveLength(1);
    expect(JSON.stringify(down)).not.toContain(SERVER_SECRET);
    await session.control(url, "car-pictures", { frames: "broken" });
    const broken = await ask("fxa", "alpha-01");
    await expect(toPicture("frame" in broken ? broken.frame : Buffer.alloc(0))).rejects.toThrow();
  });
});

describe("the bucket", () => {
  const matrix = readRoleMatrix();
  const picture = Buffer.from("fixture picture");

  it.each(ROLE_ORDER)("lets %s see and save as the owner's table says", async (role) => {
    const owner = await as("superadmin");
    expect(await savePicture(owner, NAME, picture)).toBeNull();
    const client = await as(role);
    const sees = mayAccess(matrix, role, "catalogue", "r");
    const saves = mayAccess(matrix, role, "catalogue", "w");
    expect((await listPictures(client, vi.fn())).has(NAME)).toBe(sees);
    expect((await readPicture(client, "fxa", "alpha-01")) !== null).toBe(sees);
    expect((await savePicture(client, NAME, picture)) === null).toBe(saves);
  });

  it("gives a picture made again a new address, and takes no file that isn't a car's", async () => {
    const owner = await as("superadmin");
    await savePicture(owner, NAME, picture);
    const first = (await listPictures(owner, vi.fn())).get(NAME);
    await savePicture(owner, NAME, picture);
    expect((await listPictures(owner, vi.fn())).get(NAME)).not.toBe(first);
    expect(await savePicture(owner, "nobody.x.webp", picture)).not.toBeNull();
    expect(await readPicture(owner, "../fxa", "alpha-01")).toBeNull();
  });
});

it("says how it went in words", () => {
  const none = { made: 0, none: 0, busy: 0, not_connected: 0, failed: 0 };
  expect(picturesCopy.done({ ...none, made: 1, failed: 2 })).toBe(
    "1 picture made. 2 pictures failed. Try again.",
  );
  expect(picturesCopy.done(none)).toBe("Stopped.");
});
