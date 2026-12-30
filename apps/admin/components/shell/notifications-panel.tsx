"use client";

import { Button } from "@autoverse/ui";
import { unstable_rethrow } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { markNotificationsRead } from "../../app/actions/notifications";
import { shellCopy } from "../../lib/copy";
import type { Notice } from "../../lib/shell/notifications";
import Link from "../link";
import { PanelLine } from "../overview/panel";
import { BellSays } from "./bell-button";

// The bell with each role's notifications: the person's own on top, then the system's alerts for who reads
// System. Opening one, or the button, marks as read for this person alone. It shows at once, and comes back as
// not read if it wasn't saved.

const copy = shellCopy.bell.notifications;
/** Marked in this tab, so a page that was read before the mark arrived doesn't show it as new again. */
const marked = new Set<string>();

export function NotificationsBell({
  notices,
  alerts,
}: {
  /** null: they couldn't be read. */
  notices: Notice[] | null;
  /** The system's alerts; null for who doesn't read System. */
  alerts: { unread: number; urgent: boolean; most: number; children: ReactNode } | null;
}) {
  const [, redraw] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const fresh = (notices ?? []).filter((n) => !n.read && !marked.has(n.key));
  const unread = fresh.length + (alerts?.unread ?? 0);

  function mark(keys: string[]) {
    if (keys.length === 0) return;
    setError(null);
    for (const key of keys) marked.add(key);
    redraw((n) => n + 1);
    const failed = (message: string) => {
      for (const key of keys) marked.delete(key);
      redraw((n) => n + 1);
      setError(message);
    };
    start(async () => {
      try {
        const result = await markNotificationsRead(keys);
        if (result.kind !== "done") failed(result.message);
      } catch (err) {
        unstable_rethrow(err); // a redirect (signed out) is Next's to follow
        failed(shellCopy.bell.failure.notSaved);
      }
    });
  }

  return (
    <BellSays
      words={copy}
      count={
        unread === 0 ? null : alerts && alerts.unread >= alerts.most ? `${unread}+` : String(unread)
      }
      urgent={fresh.some((n) => n.urgent) || (alerts?.urgent ?? false)}
    >
      <div className="min-h-0 overflow-y-auto">
        <section aria-label={copy.mine}>
          <Heading beside={fresh.length > 0}>
            {copy.mine}
            {fresh.length > 0 ? (
              <Button
                size="sm"
                variant="ghost"
                className="min-h-11"
                disabled={pending}
                onClick={() => mark(fresh.map((n) => n.key))}
              >
                {pending ? copy.marking : copy.markAll}
              </Button>
            ) : null}
          </Heading>
          <p role="alert" className="text-admin-error px-4 pb-2 empty:hidden">
            {error}
          </p>
          {notices === null ? (
            <PanelLine failed>{copy.failed}</PanelLine>
          ) : notices.length === 0 ? (
            <PanelLine>{copy.none}</PanelLine>
          ) : (
            <ul className="divide-admin-line divide-y">
              {notices.map((n) => (
                <Row
                  key={n.key}
                  notice={n}
                  isNew={fresh.includes(n)}
                  onOpen={() => (fresh.includes(n) ? mark([n.key]) : undefined)}
                />
              ))}
            </ul>
          )}
        </section>
        {alerts ? (
          <section aria-label={copy.alerts} className="border-admin-line border-t">
            <Heading>{copy.alerts}</Heading>
            {alerts.children}
          </section>
        ) : null}
      </div>
    </BellSays>
  );
}

const Heading = ({ children, beside }: { children: ReactNode; beside?: boolean }) => (
  <h2
    className={`text-admin-ink-muted flex min-h-11 items-center justify-between gap-2 ps-4 text-xs font-semibold ${beside ? "pe-1" : "pe-4"}`}
  >
    {children}
  </h2>
);

function Row({ notice: n, isNew, onOpen }: { notice: Notice; isNew: boolean; onOpen: () => void }) {
  const body = (
    <>
      <span
        aria-hidden="true"
        className={`mt-1.5 size-2 shrink-0 rounded-full ${isNew ? (n.urgent ? "bg-admin-error" : "bg-admin-info") : "bg-transparent"}`}
      />
      <span className="flex min-w-0 flex-col break-words">
        <span className={isNew ? "font-semibold" : ""}>
          {isNew ? (
            <span className="sr-only">
              {n.urgent ? `${copy.urgent}, ` : ""}
              {copy.notRead.toLowerCase()}:{" "}
            </span>
          ) : null}
          {n.title}
        </span>
        <span className="text-admin-ink-muted mt-0.5 text-xs">{n.note}</span>
      </span>
    </>
  );
  const shape = "flex min-h-11 gap-2.5 px-4 py-3";
  return (
    <li>
      {n.href ? (
        <Link
          href={n.href}
          onClick={onOpen}
          className={`${shape} hover:bg-admin-well focus-visible:outline-admin-focus focus-visible:outline-2 focus-visible:-outline-offset-2`}
        >
          {body}
        </Link>
      ) : (
        <div className={shape}>{body}</div>
      )}
    </li>
  );
}
