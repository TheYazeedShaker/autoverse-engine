"use client";

import { Button } from "@autoverse/ui";
import { useRouter } from "next/navigation";
import { startTransition } from "react";
import { StatusScreen } from "../components/status-screen";
import { statusCopy } from "../lib/copy";

// Any page that throws (the guard failing closed, Auth unreachable, a missing setting) shows one
// sentence and a "try again" that renders the page again. The error itself is logged on the server.
// The retry fetches the page from the server again (router.refresh), not only the browser's copy,
// so a guard that failed because Auth was briefly unreachable really runs again.
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const router = useRouter();
  const copy = statusCopy.wentWrong;
  const retry = () =>
    startTransition(() => {
      router.refresh();
      reset();
    });
  return (
    <StatusScreen
      sentence={copy.sentence}
      actionLabel={copy.action}
      action={<Button onClick={retry}>{copy.action}</Button>}
    />
  );
}
