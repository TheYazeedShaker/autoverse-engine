import { expect, it } from "vitest";
import { choicesOf } from "./choices-model";

it("puts what visitors chose most first, one name for its spellings, and the unnamed as such", () => {
  expect(
    choicesOf([{ Pearl_White: 6, dusk: 3 }, { "pearl-white": 4, "": 7 }, { gone: 0 }]),
  ).toEqual([
    { name: "Pearl White", count: 10, share: 50 },
    { name: "Not named", count: 7, share: 35 },
    { name: "Dusk", count: 3, share: 15 },
  ]);
  expect(choicesOf([{}])).toEqual([]);
});
