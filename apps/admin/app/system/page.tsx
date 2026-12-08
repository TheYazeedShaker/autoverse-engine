import type { Metadata } from "next";
import { Placeholder } from "../../components/placeholder";
import { requireStaff } from "../../lib/auth/guard";
import { homeCopy } from "../../lib/copy";
import { STAFF_ROUTES } from "../../lib/routes";

export const metadata: Metadata = { title: "System" };

// A placeholder for the System area (A7b and A19 build it). It exists so the area guard can be
// shown refusing a role end to end. Area: system (superadmin, ops and tech).
export default async function SystemPage() {
  const staff = await requireStaff(STAFF_ROUTES.system);
  return <Placeholder staff={staff} line={homeCopy.systemPlaceholder} />;
}
