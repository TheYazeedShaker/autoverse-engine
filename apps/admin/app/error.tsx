"use client";

import { Button } from "@autoverse/ui";
import { StatusScreen } from "../components/status-screen";
import { statusCopy } from "../lib/copy";

// Any page that throws (the guard failing closed, Auth unreachable, a missing setting) shows one
// sentence and a "try again" that renders the page again. The error itself is logged on the server.
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const copy = statusCopy.wentWrong;
  return (
    <StatusScreen
      sentence={copy.sentence}
      actionLabel={copy.action}
      action={<Button onClick={() => reset()}>{copy.action}</Button>}
    />
  );
}
