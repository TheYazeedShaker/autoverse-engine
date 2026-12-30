import type { Metadata } from "next";
import { AlertBell } from "../../../components/shell/alert-bell";
import { requireStaff } from "../../../lib/auth/guard";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../../lib/flags";
import { STAFF_ROUTES } from "../../../lib/routes";
import { profileCopy } from "../../profile/copy";
import { Profile } from "../../profile/profile";

export const metadata: Metadata = { title: profileCopy.title };

// Your profile (A7b), behind admin_profile, for every active staff member: it is about the person themself, so it
// has no area. Off: one line, and nothing of it is read.
export default async function ProfilePage() {
  const staff = await requireStaff(STAFF_ROUTES.profile);
  const enabled = await isFlagEnabled(FLAGS.adminProfile, ADMIN_DISTINCT_ID);
  return (
    <>
      <AlertBell staff={staff} />
      {enabled ? (
        <Profile staff={staff} />
      ) : (
        <p className="text-admin-ink-muted text-dense">{profileCopy.off}</p>
      )}
    </>
  );
}
