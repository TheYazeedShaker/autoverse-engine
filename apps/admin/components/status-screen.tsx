import { Button } from "@autoverse/ui";
import Link from "next/link";
import type { ReactNode } from "react";

// A status screen: one sentence and one button, on the admin's page surface (A3a: signed out, no
// access, link expired, too many attempts, something went wrong, not found). The sentence is the
// page's heading, so a screen reader lands on it first. `action` replaces the link when the button
// has to do something (the error boundary's "try again").

export interface StatusScreenProps {
  sentence: string;
  actionLabel: string;
  href?: string;
  action?: ReactNode;
}

export function StatusScreen({ sentence, actionLabel, href, action }: StatusScreenProps) {
  return (
    <main className="flex min-h-screen items-center justify-center px-6 py-12">
      <div className="admin-card flex w-full max-w-md flex-col items-start gap-6 rounded-lg p-8">
        <h1 className="text-xl font-semibold leading-snug">{sentence}</h1>
        {action ?? (
          <Button asChild>
            <Link href={href ?? "/"}>{actionLabel}</Link>
          </Button>
        )}
      </div>
    </main>
  );
}
