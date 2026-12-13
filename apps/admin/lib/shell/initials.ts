/** The person menu's avatar: up to two initials from the name, or the first letter of an email. */
export function initials(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "?";
  const local = trimmed.includes("@") ? (trimmed.split("@")[0] ?? "") : trimmed;
  const words = local.split(/[\s._-]+/).filter(Boolean);
  const letters = (trimmed.includes("@") ? words.slice(0, 1) : words.slice(0, 2)).map((w) =>
    [...w][0]!.toLocaleUpperCase("en"),
  );
  return letters.join("") || "?";
}
