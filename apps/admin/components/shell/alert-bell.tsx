import { Suspense } from "react";
import Link from "../link";
import { configuratorOrigin } from "../../app/catalogue/configurator";
import { systemHref } from "../../app/system/query";
import type { StaffMember } from "../../lib/auth/decide";
import { shellCopy } from "../../lib/copy";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../lib/flags";
import { requestAlerts } from "../../lib/overview/request";
import { ALERTS_READ } from "../../lib/overview/sections";
import { shellAreas } from "../../lib/shell/context";
import { PanelLine } from "../overview/panel";
import { AlertList } from "../overview/sections";
import { BellSays } from "./bell-button";

const copy = shellCopy.bell;
const SHOWN = 5;

/**
 * The alerts, on every page, for who may read the System area: read with the page and never on a timer. They
 * are marked as read in the current admin, as everywhere (D14).
 * Every page has this once (routes.test.ts).
 */
export function AlertBell({ staff }: { staff: StaffMember }) {
  return (
    <Suspense>
      <Alerts staff={staff} />
    </Suspense>
  );
}

async function Alerts({ staff }: { staff: StaffMember }) {
  const [{ areas }, on] = await Promise.all([
    shellAreas(staff),
    isFlagEnabled(FLAGS.adminTopBar, ADMIN_DISTINCT_ID),
  ]);
  if (!on || !areas.includes("system")) return null;
  const [alerts, system] = await Promise.all([
    requestAlerts(),
    isFlagEnabled(FLAGS.adminSystem, ADMIN_DISTINCT_ID),
  ]);
  if (alerts.state === "hidden") return null;
  const rows = alerts.state === "ok" ? alerts.data : [];
  const unread = rows.filter((a) => !a.read);
  const origin = configuratorOrigin();
  return (
    <BellSays
      count={
        unread.length === 0
          ? null
          : unread.length >= ALERTS_READ
            ? `${ALERTS_READ}+`
            : `${unread.length}`
      }
      urgent={unread.some((a) => a.level === "bad")}
    >
      <div className="min-h-0 overflow-y-auto">
        {alerts.state === "failed" ? (
          <PanelLine failed>{copy.failed}</PanelLine>
        ) : rows.length === 0 ? (
          <PanelLine>{copy.empty}</PanelLine>
        ) : (
          <AlertList rows={rows.slice(0, SHOWN)} now={new Date()} />
        )}
      </div>
      {system || origin ? (
        <div className="border-admin-line flex flex-wrap items-center justify-between gap-x-4 border-t px-4 text-xs font-semibold">
          {system ? (
            <Link
              href={systemHref("alerts")}
              prefetch={false}
              className="admin-link flex min-h-11 items-center"
            >
              {copy.all}
            </Link>
          ) : null}
          {origin && unread.length > 0 ? (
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
    </BellSays>
  );
}
