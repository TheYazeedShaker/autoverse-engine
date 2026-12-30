import type { ReactNode } from "react";
import { headers } from "next/headers";
import { AdminShell } from "../../components/shell/admin-shell";
import { requireStaff } from "../../lib/auth/guard";
import { PATH_HEADER } from "../../lib/log";
import { routeAt } from "../../lib/routes";

// The shell around every staff page. It is drawn when somebody arrives or reloads, and stays while they
// move between pages, so it is not a page's guard and must never be taken for one: each page calls
// requireStaff itself, on every request for it (routes.test.ts). Here the same guard runs for the page
// that was asked for, before anything is sent, so a refusal is still a real redirect; both share one set
// of reads.
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const staff = await requireStaff(routeAt((await headers()).get(PATH_HEADER)));
  return <AdminShell staff={staff}>{children}</AdminShell>;
}
