import { Placeholder } from "../components/placeholder";
import { requireStaff } from "../lib/auth/guard";
import { homeCopy } from "../lib/copy";
import { STAFF_ROUTES } from "../lib/routes";

// The admin home: a placeholder until the shell (A3b) and Overview (A6). Area: overview.
export default async function HomePage() {
  const staff = await requireStaff(STAFF_ROUTES.home);
  return <Placeholder staff={staff} line={homeCopy.placeholder} />;
}
