// @vitest-environment jsdom
// The car's picture and the button that makes them: what is drawn without one, and one car at a time.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CarPicture } from "./car-picture";
import { MakePictures } from "./make-pictures";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  router.refresh.mockClear();
});

describe("CarPicture", () => {
  it("fills its frame, and draws the car when there is no picture or it can't be loaded", () => {
    const { container, rerender } = render(<CarPicture src={null} label="Alpha" />);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByRole("img", { name: "Alpha" })).toBeTruthy();
    rerender(<CarPicture src="/catalogue/picture?v=1" label="Alpha" />);
    const picture = screen.getByRole("img", { name: "Alpha" });
    expect(picture.className).toContain("object-cover");
    fireEvent.error(picture);
    expect(container.querySelector("img")).toBeNull();
    // A new address is tried again.
    rerender(<CarPicture src="/catalogue/picture?v=2" label="Alpha" />);
    expect(container.querySelector("img")).toBeTruthy();
  });
});

describe("MakePictures", () => {
  const cars = ["a", "b", "c"].map((modelKey) => ({ brandKey: "fx", modelKey }));
  const answers = (results: string[]) => {
    const fetcher = vi.fn(async () =>
      Response.json({ result: results[fetcher.mock.calls.length - 1] }),
    );
    vi.stubGlobal("fetch", fetcher);
    return fetcher;
  };
  const press = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));

  it("starts only when pressed, asks for one at a time and says how it went", async () => {
    const fetcher = answers(["made", "none", "made"]);
    render(<MakePictures cars={cars} />);
    expect(fetcher).not.toHaveBeenCalled();
    press(/Make 3 missing pictures/);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toMatch(
        /^2 pictures made. 1 picture couldn't/,
      ),
    );
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("stops at once when every other car would get the same answer", async () => {
    const fetcher = answers(["not_connected"]);
    render(<MakePictures cars={cars} />);
    press(/Make 3/);
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/isn't connected/));
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("can be stopped after the one being made", async () => {
    let finish = (_: Response) => {};
    const fetcher = vi.fn(() => new Promise<Response>((done) => (finish = done)));
    vi.stubGlobal("fetch", fetcher);
    render(<MakePictures cars={cars} />);
    press(/Make 3/);
    press(/Stop/);
    finish(Response.json({ result: "made" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("1 picture made."));
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("counts an answer it doesn't know as failed", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ result: "something else" }));
    render(<MakePictures cars={cars.slice(0, 1)} />);
    press(/Make 1/);
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/failed/));
  });

  it("isn't there when nothing is missing", () => {
    const { container } = render(<MakePictures cars={[]} />);
    expect(container.innerHTML).toBe("");
  });
});
