import Link from "next/link";
import { NO_LINKS, type CatalogueLinks } from "../../lib/cars/links";
import { overviewCopy } from "../../lib/overview/copy";
import type { Loaded } from "../../lib/overview/read";
import { ALERTS_READ, type Alert, type Change } from "../../lib/overview/sections";
import { ago, changeLine, clip, clockOrDay } from "../../lib/overview/words";
import { STAFF_ROUTES } from "../../lib/routes";
import { NameLink } from "../name-link";
import { Panel, PanelLine } from "./panel";

// The design's "What changed", and the alerts themselves, which have no page of their own yet. A section
// the person can't read, or whose function the database doesn't have, isn't here at all.

const copy = overviewCopy;
const ALERTS_SHOWN = 5;

const DOT: Record<Alert["level"], string> = {
  bad: "bg-admin-error",
  warning: "bg-admin-warning",
  info: "bg-admin-info",
};

/** The alerts as the Overview and the top bar's bell list them. */
export function AlertList({
  rows,
  now,
  links = NO_LINKS,
}: {
  rows: readonly Alert[];
  now: Date;
  links?: CatalogueLinks;
}) {
  return (
    <ul className="divide-admin-line divide-y">
      {rows.map((a) => {
        const loud = a.level === "bad" && !a.read;
        const about = links.inTitle(a.title);
        return (
          <li key={a.id} className={`flex gap-2.5 px-4 py-3 ${loud ? "bg-admin-error-bg" : ""}`}>
            <span
              aria-hidden="true"
              className={`mt-1.5 size-2 shrink-0 rounded-full ${DOT[a.level]}`}
            />
            <div className={`min-w-0 break-words ${loud ? "text-admin-error" : ""}`}>
              <p className="font-semibold">
                <span className="sr-only">
                  {copy.alerts.level[a.level]}
                  {a.read ? "" : `, ${copy.alerts.notRead}`}:{" "}
                </span>
                {about ? (
                  <>
                    <NameLink name={about.name} href={about.href} inLine />
                    {about.rest}
                  </>
                ) : (
                  a.title
                )}
              </p>
              <p className={`mt-0.5 text-xs ${loud ? "" : "text-admin-ink-muted"}`}>
                {a.body ? `${clip(a.body)} · ` : null}
                <time dateTime={a.at}>{ago(a.at, now)}</time>
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function Alerts({
  alerts,
  now,
  links = NO_LINKS,
}: {
  links?: CatalogueLinks;
  alerts: Exclude<Loaded<Alert[]>, { state: "hidden" }>;
  now: Date;
}) {
  const rows = alerts.state === "ok" ? alerts.data : [];
  const unread = rows.filter((a) => !a.read);
  const urgent = unread.some((a) => a.level === "bad");
  return (
    <Panel
      id="overview-alerts"
      title={copy.alerts.title}
      beside={
        unread.length > 0 ? (
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-semibold ${urgent ? "bg-admin-error-bg text-admin-error" : "bg-admin-warning-bg text-admin-warning"}`}
          >
            {copy.alerts.unread(
              unread.length >= ALERTS_READ ? `${ALERTS_READ}+` : `${unread.length}`,
            )}
          </span>
        ) : null
      }
    >
      {alerts.state === "failed" ? (
        <PanelLine failed>{copy.alerts.failed}</PanelLine>
      ) : rows.length === 0 ? (
        <PanelLine>{copy.alerts.empty}</PanelLine>
      ) : (
        <AlertList rows={rows.slice(0, ALERTS_SHOWN)} now={now} links={links} />
      )}
    </Panel>
  );
}

export function Changes({
  changes,
  now,
  links = NO_LINKS,
}: {
  links?: CatalogueLinks;
  changes: Exclude<Loaded<Change[]>, { state: "hidden" }>;
  now: Date;
}) {
  return (
    <Panel
      id="overview-activity"
      title={copy.changes.title}
      beside={
        <Link
          href={STAFF_ROUTES.changes.path}
          prefetch={false}
          className="admin-link ms-auto flex min-h-11 items-center text-xs font-semibold"
        >
          {copy.changes.all}
        </Link>
      }
    >
      {changes.state === "failed" ? (
        <PanelLine failed>{copy.changes.failed}</PanelLine>
      ) : changes.data.length === 0 ? (
        <PanelLine>{copy.changes.empty}</PanelLine>
      ) : (
        <ul className="divide-admin-line divide-y">
          {changes.data.map((c) => {
            const { who, what, where } = changeLine(c);
            return (
              <li
                key={c.id}
                className="flex min-h-11 items-start justify-between gap-3 px-4 py-2.5"
              >
                <span className="min-w-0 break-words">
                  {what}
                  <span className="text-admin-ink-muted block text-xs">
                    {where ? <NameLink name={where} href={links.ofChange(c)} inLine /> : null}
                    {where && who ? " · " : null}
                    {who}
                  </span>
                </span>
                <span className="text-admin-ink-muted text-xs whitespace-nowrap tabular-nums">
                  {c.at ? <time dateTime={c.at}>{clockOrDay(c.at, now)}</time> : copy.missing}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
