import { Suspense } from "react";
import Link from "../link";
import { configuratorOrigin } from "../../app/catalogue/configurator";
import { systemHref } from "../../app/system/query";
import { shellCopy } from "../../lib/copy";
import type { StaffMember } from "../../lib/auth/decide";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../lib/flags";
import { requestAlerts } from "../../lib/overview/request";
import { ALERTS_READ } from "../../lib/overview/sections";
import { shellAreas } from "../../lib/shell/context";
import { NOTIFIED, readNotifications, toNotices, type Notice } from "../../lib/shell/notifications";
import { openAreas } from "../../lib/shell/open-areas";
import { PanelLine } from "../overview/panel";
import { AlertList } from "../overview/sections";
import { BellSays } from "./bell-button";
import { NotificationsBell } from "./notifications-panel";

const copy = shellCopy.bell;
const SHOWN = 5;

/**
 * The bell, on every page: the system's alerts for who may read the System area, and behind
 * admin_role_notifications each role's own notifications. Read with the page and never on a timer. The alerts
 * are marked as read in the current admin, as everywhere (D14).
 * Every page has this once (routes.test.ts).
 */
export function AlertBell({ staff }: { staff: StaffMember }) {
  return (
    <Suspense>
      <Bell staff={staff} />
    </Suspense>
  );
}

async function Bell({ staff }: { staff: StaffMember }) {
  const [{ areas }, on, mine] = await Promise.all([
    shellAreas(staff),
    isFlagEnabled(FLAGS.adminTopBar, ADMIN_DISTINCT_ID),
    NOTIFIED.has(staff.role)
      ? isFlagEnabled(FLAGS.adminRoleNotifications, ADMIN_DISTINCT_ID)
      : false,
  ]);
  const system = areas.includes("system");
  if (!on || !(system || mine)) return null;
  const now = new Date();
  const [alerts, notifications] = await Promise.all([
    system ? requestAlerts() : ({ state: "hidden" } as const),
    mine ? readMine(staff, now) : ("missing" as const),
  ]);
  const list = alerts.state === "hidden" ? null : <AlertsPart alerts={alerts} now={now} />;
  const rows = alerts.state === "ok" ? alerts.data : [];
  const unread = rows.filter((a) => !a.read);
  const urgent = unread.some((a) => a.level === "bad");
  if (notifications !== "missing")
    return (
      <NotificationsBell
        notices={notifications}
        alerts={list && { unread: unread.length, urgent, most: ALERTS_READ, children: list }}
      />
    );
  if (!list) return null;
  return (
    <BellSays
      count={
        unread.length === 0
          ? null
          : unread.length >= ALERTS_READ
            ? `${ALERTS_READ}+`
            : `${unread.length}`
      }
      urgent={urgent}
    >
      {list}
    </BellSays>
  );
}

async function readMine(staff: StaffMember, now: Date): Promise<Notice[] | null | "missing"> {
  const [rows, open] = await Promise.all([
    readNotifications(await serverClient(), await requestLogger()),
    openAreas(staff),
  ]);
  return Array.isArray(rows) ? toNotices(rows, open, now) : rows;
}

async function AlertsPart({
  alerts,
  now,
}: {
  alerts: Exclude<Awaited<ReturnType<typeof requestAlerts>>, { state: "hidden" }>;
  now: Date;
}) {
  const system = await isFlagEnabled(FLAGS.adminSystem, ADMIN_DISTINCT_ID);
  const rows = alerts.state === "ok" ? alerts.data : [];
  const origin = configuratorOrigin();
  return (
    <>
      <div className="min-h-0 overflow-y-auto">
        {alerts.state === "failed" ? (
          <PanelLine failed>{copy.failed}</PanelLine>
        ) : rows.length === 0 ? (
          <PanelLine>{copy.empty}</PanelLine>
        ) : (
          <AlertList rows={rows.slice(0, SHOWN)} now={now} />
        )}
      </div>
      {system || origin ? (
        <div className="border-admin-line flex flex-wrap items-center justify-between gap-x-4 border-t px-4 text-xs font-semibold">
          {system ? (
            <Link href={systemHref("alerts")} className="admin-link flex min-h-11 items-center">
              {copy.all}
            </Link>
          ) : null}
          {origin && rows.some((a) => !a.read) ? (
            <a
              href={`${origin}/admin`}
              target="_blank"
              rel="noopener noreferrer"
              className="admin-link flex min-h-11 items-center"
            >
              {copy.markRead}
              <span className="sr-only">{copy.newTab}</span>
            </a>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
