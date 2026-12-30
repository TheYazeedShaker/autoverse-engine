import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AlertBell } from "../../../components/shell/alert-bell";
import { AreaSkeleton } from "../../../components/shell/area-skeleton";
import { requireStaff } from "../../../lib/auth/guard";
import type { StaffMember } from "../../../lib/auth/decide";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../../lib/flags";
import { TRACE_HEADER } from "../../../lib/log";
import { STAFF_ROUTES } from "../../../lib/routes";
import { checkLinks, checkLinksDaily, hideLink, saveLink } from "../../links/actions";
import { linksCopy as copy } from "../../links/copy";
import { LinksPage } from "../../links/links-page";
import { loadLinks, loadOwn, loadVisits } from "../../links/load";

export const metadata: Metadata = { title: "Links" };

// The links we hand out, for every active staff member, behind the admin_links flag. Off: there is no such page
// and no such line in the menu, and no link is read.
export default async function Page() {
  const staff = await requireStaff(STAFF_ROUTES.links);
  const enabled = await isFlagEnabled(
    FLAGS.adminLinks,
    ADMIN_DISTINCT_ID,
    (await headers()).get(TRACE_HEADER) ?? undefined,
  );
  if (!enabled) notFound();
  return (
    <>
      <AlertBell staff={staff} />
      <Suspense fallback={<AreaSkeleton area="links" label={copy.loading} />}>
        <Loaded staff={staff} />
      </Suspense>
    </>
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
      checkDaily={checkLinksDaily}
      changes={read.canChange ? { save: saveLink, hide: hideLink } : undefined}
    />
  );
}
