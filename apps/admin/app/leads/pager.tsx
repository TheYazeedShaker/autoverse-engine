import { Button } from "@autoverse/ui";
import Link from "../../components/link";

/** Newer and older pages of a list that is paged on the server. Nothing when there is one page. */
export function Pager({
  label,
  newer,
  older,
}: {
  label: string;
  newer: { label: string; href: string } | null;
  older: { label: string; href: string } | null;
}) {
  if (!newer && !older) return null;
  return (
    <nav aria-label={label} className="flex justify-end gap-2">
      {[newer, older].map((to) =>
        to ? (
          <Button key={to.label} asChild variant="secondary" className="min-h-11">
            <Link href={to.href}>{to.label}</Link>
          </Button>
        ) : null,
      )}
    </nav>
  );
}
