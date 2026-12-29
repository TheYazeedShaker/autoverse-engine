import Link from "next/link";

/**
 * A brand's or a car's name: a link to its Catalogue page when the person can open it, else its words.
 * `inLine`: it sits in a line of text, so its touch area reaches past the line without moving it.
 */
export function NameLink({
  name,
  href,
  inLine = false,
}: {
  name: string;
  href: string | null;
  inLine?: boolean;
}) {
  return href ? (
    <Link
      href={href}
      prefetch={false}
      className={`admin-link inline-flex min-h-11 min-w-11 items-center break-words ${inLine ? "-my-3 align-middle" : ""}`}
    >
      {name}
    </Link>
  ) : (
    name
  );
}
