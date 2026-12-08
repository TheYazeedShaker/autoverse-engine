import { Button } from "@autoverse/ui";
import Link from "next/link";
import type { StaffMember } from "../lib/auth/decide";
import { ROLE_LABELS } from "../lib/auth/roles";
import { homeCopy } from "../lib/copy";

// The guarded placeholder (A3a): who is signed in, with which role, and the way out. The shell (A3b)
// replaces it. The name is the person's own, shown only to them.
export function Placeholder({ staff, line }: { staff: StaffMember; line: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center px-6 py-12">
      <div className="admin-card flex w-full max-w-md flex-col items-start gap-6 rounded-lg p-8">
        <div className="flex flex-col gap-2">
          <h1 className="text-xl font-semibold leading-snug">
            {homeCopy.signedInAs} <span className="break-all">{staff.name}</span> ·{" "}
            {ROLE_LABELS[staff.role]}
          </h1>
          <p className="admin-muted text-sm">{line}</p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <form action="/sign-out" method="post">
            <Button type="submit">{homeCopy.signOut}</Button>
          </form>
          <Link className="admin-link text-sm" href="/set-password">
            {homeCopy.setPassword}
          </Link>
        </div>
      </div>
    </main>
  );
}
