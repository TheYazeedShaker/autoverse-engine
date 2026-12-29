import Link from "next/link";

/** A brand's or a car's name: a link to its Catalogue page when the person can open it, else its words. */
export function NameLink({ name, href }: { name: string; href: string | null }) {
  return href ? (
    <Link
      href={href}
      prefetch={false}
      className="admin-link inline-flex min-h-11 min-w-11 items-center break-words"
    >
      {name}
    </Link>
  ) : (
    name
  );
}
