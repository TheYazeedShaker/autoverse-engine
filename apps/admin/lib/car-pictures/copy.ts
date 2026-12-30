import type { MakeResult } from "./names";

const cars = (n: number) => `${n} ${n === 1 ? "picture" : "pictures"}`;

/** The words around making the cars' pictures. */
export const picturesCopy = {
  make: (n: number) => `Make ${n} missing ${n === 1 ? "picture" : "pictures"}`,
  again: (n: number) => (n === 1 ? "Make the picture again" : "Make the pictures again"),
  stop: "Stop",
  making: (at: number, of: number) => `Making ${at} of ${of}. Keep this page open.`,
  done: (t: Record<MakeResult, number>): string =>
    [
      t.made > 0 ? `${cars(t.made)} made.` : null,
      t.none > 0 ? `${cars(t.none)} couldn't be made: the configurator has no first view.` : null,
      t.failed > 0 ? `${cars(t.failed)} failed. Try again.` : null,
      t.busy > 0 ? "The configurator is busy. Wait a minute, then press again for the rest." : null,
      t.not_connected > 0 ? "The configurator isn't connected to the admin yet." : null,
    ]
      .filter(Boolean)
      .join(" ") || "Stopped.",
};
