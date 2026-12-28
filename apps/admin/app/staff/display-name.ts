import type { StaffUser } from "./contract";
import { usersCopy } from "./copy";

/** Who this is, unmistakably: the name, with the end of their id when the name alone doesn't say. */
export function displayName(user: Pick<StaffUser, "name" | "shortId">): string {
  const name = user.name ?? usersCopy.noName;
  return user.shortId ? `${name} (${usersCopy.id(user.shortId)})` : name;
}
