/**
 * What an action that changes something answers. done: it was done. refused: it was not. unconfirmed:
 * nobody knows, so the page says so and offers no second try until the person has looked.
 */
export type ActionResult =
  | { kind: "done" }
  | { kind: "refused"; message: string }
  | { kind: "unconfirmed"; message: string };
