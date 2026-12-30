import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AdminShell } from "../../components/shell/admin-shell";
import { requireStaff } from "../../lib/auth/guard";
import type { StaffMember } from "../../lib/auth/decide";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../lib/flags";
import { TRACE_HEADER } from "../../lib/log";
import { STAFF_ROUTES } from "../../lib/routes";
import { checkLinks, hideLink, saveLink } from "./actions";
import { linksCopy as copy } from "./copy";
import { LinksPage } from "./links-page";
import { loadLinks, loadOwn, loadVisits } from "./load";

export const metadata: Metadata = { title: "Links" };

// The links we hand out, for every active staff member, behind the admin_links flag. Off: there is no such page
// and no such line in the menu, and no link is read.
export default async function Page() {
  const staff = await requireStaff(STAFF_ROUTES.links);
  const enabled = await isFlagEnabled(
    FLAGS.adminLinks,
    ADMIN_DISTINCT_ID,
    undefined,
    undefined,
    (await headers()).get(TRACE_HEADER) ?? undefined,
  );
  if (!enabled) notFound();
  return (
    <AdminShell staff={staff} area="links">
      <Suspense
        fallback={
          <p
            role="status"
            className="admin-card border-admin-line text-admin-ink-muted text-dense rounded-lg border px-4 py-12 text-center"
          >
            {copy.loading}
          </p>
        }
      >
        <Loaded staff={staff} />
      </Suspense>
    </AdminShell>
  );
}

async function Loaded({ staff }: { staff: StaffMember }) {
  // Asked together; only the list is waited for. The rest arrives in its place.
  const [own, visits] = [loadOwn(staff).catch(() => []), loadVisits(staff).catch(() => null)];
  const read = await loadLinks();
  if (typeof read === "string")
    return (
      <p
        role="alert"
        className="admin-card border-admin-line text-admin-error text-dense rounded-lg border px-4 py-4"
      >
        {copy.failure[read]}
      </p>
    );
  return (
    <LinksPage
      links={read.links}
      role={staff.role}
      own={own}
      visits={visits}
      check={checkLinks}
      changes={read.canChange ? { save: saveLink, hide: hideLink } : undefined}
    />
  );
}
