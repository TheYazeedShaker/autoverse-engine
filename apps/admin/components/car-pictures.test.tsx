// @vitest-environment jsdom
// The car's picture, and the missing ones made in the background: what is drawn without one, one car at a
// time, and which cars are asked for again.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const CARS = ["a", "b", "c"].map((modelKey) => ({ brandKey: "fx", modelKey }));
let CarPicture: typeof import("./car-picture").CarPicture;
let MissingPictures: typeof import("./missing-pictures").MissingPictures;
/** As a page that is loaded again: nothing is remembered but the session's storage. */
async function load() {
  cleanup();
  vi.resetModules();
  ({ CarPicture } = await import("./car-picture"));
  ({ MissingPictures } = await import("./missing-pictures"));
}
beforeEach(async () => {
  sessionStorage.clear();
  await load();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Answers by car; "" is an answer that isn't one. */
function answers(by: Record<string, string>) {
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (_: string, { body }: { body: string }) => {
    const { model } = JSON.parse(body) as { model: string };
    asked.push(model);
    return by[model] ? Response.json({ result: by[model] }) : new Response("<html>");
  });
  return asked;
}
const open = (cars = CARS) => act(async () => void render(<MissingPictures cars={cars} />));

describe("CarPicture", () => {
  it("fills its frame, and draws the car when there is no picture or it can't be loaded", () => {
    const of = (src: string | null) => <CarPicture src={src} cars={CARS} label="Alpha" />;
    const { container, rerender } = render(of(null));
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByRole("img", { name: "Alpha" })).toBeTruthy();
    rerender(of("/catalogue/picture?v=1"));
    const picture = screen.getByRole("img", { name: "Alpha" });
    expect(picture.className).toContain("object-cover");
    fireEvent.error(picture);
    expect(container.querySelector("img")).toBeNull();
    // A new address is tried again.
    rerender(of("/catalogue/picture?v=2"));
    expect(container.querySelector("img")).toBeTruthy();
  });
});

describe("the missing pictures", () => {
  it("are made one at a time, and each appears when it is ready", async () => {
    const waiting: (() => void)[] = [];
    const fetcher = vi.fn(
      () =>
        new Promise<Response>((done) =>
          waiting.push(() => done(Response.json({ result: "made" }))),
        ),
    );
    vi.stubGlobal("fetch", fetcher);
    const { container } = render(
      CARS.map((car) => <CarPicture key={car.modelKey} src={null} cars={[car]} label="x" />),
    );
    await open();
    expect(fetcher).toHaveBeenCalledTimes(1);
    // Another page with the same cars asks for nothing twice.
    await open();
    expect(fetcher).toHaveBeenCalledTimes(1);
    await act(async () => waiting[0]?.());
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect([...container.querySelectorAll("img")].map((i) => i.getAttribute("src"))).toEqual([
      expect.stringContaining("/catalogue/picture?brand=fx&model=a&v="),
    ]);
    for (const next of [1, 2, 3]) await act(async () => waiting[next]?.());
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(container.querySelectorAll("img")).toHaveLength(3);
  });

  it("says nothing, and doesn't ask again in this session for one that couldn't be made", async () => {
    let asked = answers({ a: "none", b: "failed", c: "made" });
    await open();
    expect(asked).toEqual(["a", "b", "c"]);
    expect(document.body.textContent).toBe("");
    await load();
    asked = answers({ c: "made" });
    await open();
    expect(asked).toEqual(["c"]);
  });

  it.each(["busy", "not_connected"])("stops at %s, and asks again on a later page", async (why) => {
    const asked = answers({ a: why });
    await open();
    expect(asked).toEqual(["a"]);
    await open();
    expect(asked).toEqual(["a", "a"]);
  });

  it("stops when there is no real answer, and starts after that car next time", async () => {
    const asked = answers({ b: "made", c: "made" });
    await open();
    expect(asked).toEqual(["a"]);
    await open();
    expect(asked).toEqual(["a", "b", "c"]);
  });

  it("works without the session's storage", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const asked = answers({ a: "none", b: "made", c: "made" });
    await open();
    await open();
    expect(asked).toEqual(["a", "b", "c"]);
  });
});
