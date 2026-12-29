import type { StaffUser } from "./contract";
import { usersCopy } from "./copy";

/** Who this is, unmistakably: when the name alone doesn't say, their email, or the end of their id. */
export function displayName(user: Pick<StaffUser, "name" | "shortId" | "account">): string {
  const name = user.name ?? usersCopy.noName;
  if (!user.shortId) return name;
  const { shortId } = user;
  return `${name} (${user.account?.email ?? usersCopy.id(shortId)})`;
}
