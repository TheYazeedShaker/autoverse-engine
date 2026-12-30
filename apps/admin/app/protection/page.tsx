import { redirect } from "next/navigation";
import { requireStaff } from "../../lib/auth/guard";
import { STAFF_ROUTES } from "../../lib/routes";
import { carsHref } from "../catalogue/query";

// Protection (A19) is part of the Catalogue (owner, 2026-12-29). Its old address opens the cars whose
// pictures aren't protected, for the people who could open it before.
export default async function ProtectionPage() {
  await requireStaff(STAFF_ROUTES.protection);
  redirect(carsHref({ need: "unprotected" }));
}
