import Link from "next/link";
import type { ReactNode } from "react";
import { NO_LINKS, type CatalogueLinks } from "../../lib/cars/links";
import { overviewCopy } from "../../lib/overview/copy";
import type { Loaded } from "../../lib/overview/read";
import {
  ALERTS_READ,
  type Alert,
  type Change,
  type OverviewSections,
} from "../../lib/overview/sections";
import { ago, changeLine, clip, clockOrDay } from "../../lib/overview/words";
import { STAFF_ROUTES } from "../../lib/routes";
import { NameLink } from "../name-link";

// The design's two panels under the figures: Recent activity on the left, Alerts on the right (about
// two to one on a desktop, one above the other below that). A section the person can't read, or whose
// function the database doesn't have, isn't here at all, and the other takes the width.

const copy = overviewCopy;
const ALERTS_SHOWN = 5;

export function Sections({
  sections,
  now,
  links = NO_LINKS,
}: {
  sections: OverviewSections;
  now: Date;
  links?: CatalogueLinks;
}) {
  const { alerts, changes } = sections;
  const both = alerts.state !== "hidden" && changes.state !== "hidden";
  if (alerts.state === "hidden" && changes.state === "hidden") return null;
  return (
    <div
      className={`grid grid-cols-1 items-start gap-3 ${both ? "lg:grid-cols-[minmax(0,2.1fr)_minmax(0,1fr)]" : ""}`}
    >
      {changes.state === "hidden" ? null : <Changes changes={changes} now={now} links={links} />}
      {alerts.state === "hidden" ? null : <Alerts alerts={alerts} now={now} links={links} />}
    </div>
  );
}

function Panel({
  id,
  title,
  beside,
  children,
}: {
  id: string;
  title: string;
  beside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="admin-card border-admin-line text-dense min-w-0 overflow-hidden rounded-lg border"
    >
      <div className="border-admin-line flex min-h-11 items-center gap-2 border-b px-4">
        <h2 id={id} className="font-semibold">
          {title}
        </h2>
        {beside}
      </div>
      {children}
    </section>
  );
}

const Line = ({ children }: { children: ReactNode }) => (
  <p className="text-admin-ink-muted px-4 py-3">{children}</p>
);
const FailedLine = ({ children }: { children: ReactNode }) => (
  <p role="status" className="text-admin-error px-4 py-3">
    {children}
  </p>
);

const DOT: Record<Alert["level"], string> = {
  bad: "bg-admin-error",
  warning: "bg-admin-warning",
  info: "bg-admin-info",
};

function Alerts({
  alerts,
  now,
  links,
}: {
  links: CatalogueLinks;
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
        <FailedLine>{copy.alerts.failed}</FailedLine>
      ) : rows.length === 0 ? (
        <Line>{copy.alerts.empty}</Line>
      ) : (
        <ul className="divide-admin-line divide-y">
          {rows.slice(0, ALERTS_SHOWN).map((a) => {
            const loud = a.level === "bad" && !a.read;
            const about = links.inTitle(a.title);
            return (
              <li
                key={a.id}
                className={`flex gap-2.5 px-4 py-3 ${loud ? "bg-admin-error-bg" : ""}`}
              >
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
      )}
    </Panel>
  );
}

function Changes({
  changes,
  now,
  links,
}: {
  links: CatalogueLinks;
  changes: Exclude<Loaded<Change[]>, { state: "hidden" }>;
  now: Date;
}) {
  const head =
    "text-admin-ink-muted px-2.5 py-2 text-start text-xs font-semibold tracking-wide uppercase first:ps-4 last:pe-4";
  return (
    <Panel
      id="overview-activity"
      title={copy.changes.title}
      beside={
        <>
          <span className="text-admin-ink-muted text-xs">{copy.changes.latest}</span>
          <Link
            href={STAFF_ROUTES.changes.path}
            prefetch={false}
            className="text-admin-ink-muted hover:text-admin-ink focus-visible:outline-admin-focus ms-auto flex min-h-11 items-center rounded-sm text-xs font-semibold focus-visible:outline-2"
          >
            {copy.changes.all}
          </Link>
        </>
      }
    >
      {changes.state === "failed" ? (
        <FailedLine>{copy.changes.failed}</FailedLine>
      ) : changes.data.length === 0 ? (
        <Line>{copy.changes.empty}</Line>
      ) : (
        <table aria-labelledby="overview-activity" className="w-full border-collapse">
          <thead>
            <tr className="border-admin-line border-b">
              <th scope="col" className={head}>
                {copy.changes.time}
              </th>
              <th scope="col" className={`${head} max-md:hidden`}>
                {copy.changes.actor}
              </th>
              <th scope="col" className={head}>
                {copy.changes.action}
              </th>
              <th scope="col" className={`${head} max-md:hidden`}>
                {copy.changes.entity}
              </th>
            </tr>
          </thead>
          <tbody>
            {changes.data.map((c) => {
              const { who, what, where } = changeLine(c);
              const place = where ? (
                <NameLink name={where} href={links.ofChange(c)} inLine />
              ) : null;
              return (
                <tr key={c.id} className="border-admin-line border-b align-top last:border-b-0">
                  <td className="text-admin-ink-muted py-2 ps-4 pe-2.5 whitespace-nowrap tabular-nums">
                    {c.at ? <time dateTime={c.at}>{clockOrDay(c.at, now)}</time> : copy.missing}
                  </td>
                  <td className="px-2.5 py-2 font-semibold max-md:hidden">{who}</td>
                  <td className="px-2.5 py-2 break-words max-md:pe-4">
                    {what}
                    {/* On a phone the who and the what-to sit under the action. */}
                    <span className="text-admin-ink-muted block text-xs md:hidden">
                      {place}
                      {place && who ? " · " : null}
                      {who}
                    </span>
                  </td>
                  <td className="text-admin-ink-muted py-2 ps-2.5 pe-4 break-words max-md:hidden">
                    {place ?? copy.missing}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Panel>
  );
}
