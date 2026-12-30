import Link from "../../components/link";
import type { StaffMember } from "../../lib/auth/decide";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../lib/flags";
import { STAFF_ROUTES } from "../../lib/routes";
import { profileCopy } from "./copy";

/** One quiet line on the Overview, only for somebody without a name, and gone once they have one. */
export async function AskName({ staff }: { staff: StaffMember }) {
  if (!staff.nameMissing || !(await isFlagEnabled(FLAGS.adminProfile, ADMIN_DISTINCT_ID)))
    return null;
  return (
    <p className="text-admin-ink-muted text-dense flex flex-wrap items-center gap-x-2">
      {profileCopy.ask.text}
      <Link
        href={STAFF_ROUTES.profile.path}
        className="text-admin-ink focus-visible:outline-admin-focus inline-flex min-h-11 items-center underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {profileCopy.ask.link}
      </Link>
    </p>
  );
}
