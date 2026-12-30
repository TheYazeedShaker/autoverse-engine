import { Button, KpiCard, Tabs } from "@autoverse/ui";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import type { StaffMember } from "../../lib/auth/decide";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { requestCars } from "../../lib/cars/car-map";
import { Notice, PANEL } from "../../lib/live/parts";
import { dayWords, num } from "../../lib/live/words";
import { dateIn } from "../../lib/overview/figures";
import { mayRead } from "../../lib/overview/read";
import { shellAreas } from "../../lib/shell/context";
import { openAreas } from "../../lib/shell/open-areas";
import { FailedLine, Line, Panel as ChartPanel } from "../analytics/parts";
import { parseAnalyticsQuery } from "../analytics/query";
import { readTraffic } from "../analytics/read";
import { Speed } from "../analytics/speed";
import { configuratorOrigin } from "../catalogue/configurator";
import {
  CurrentAdminLink,
  FigureRow,
  LineList,
  Panel,
  Quiet,
  type ListLine,
} from "../catalogue/view-parts";
import { systemCopy as copy } from "./copy";
import {
  alertRows,
  checkRows,
  clientRows,
  namesFrom,
  questionLines,
  signInRows,
  wrongNow,
} from "./model";
import { placeHref, systemHref, TABS, type Place, type SystemTab } from "./query";
import { CHECK_DAYS, readSystem, type AlertEmails, type Answer, type SignInsAnswer } from "./read";
import type { CheckRow } from "./rows";
import { AlertsTable, ChecksTable, CountriesTable, RecipientsTable, SignInsTable } from "./tables";

// System (A7b), view only: what is wrong now, and under it a tab for the configurators and the server, one
// for the alerts and their emails, and one for who signs in to N-Gen. Tech and operations first; the owner also sees addresses. Company
// wide: no market changes it. Read on each load, never on a timer. A part that can't be read says so.

export function System({ staff, tab }: { staff: StaffMember; tab: SystemTab }) {
  return (
    <Suspense
      fallback={
        <p role="status" className={`${PANEL} text-admin-ink-muted`}>
          {copy.loading}
        </p>
      }
    >
      <Loaded staff={staff} tab={tab} />
    </Suspense>
  );
}

async function Loaded({ staff, tab }: { staff: StaffMember; tab: SystemTab }) {
  const [supabase, log, now] = [await serverClient(), await requestLogger(), new Date()];
  const week = parseAnalyticsQuery({ period: "7d" }, now);
  const [read, traffic, cars, open, { areas }, changes] = await Promise.all([
    readSystem(supabase, log),
    tab === "configurators" ? readTraffic(supabase, staff, week, log) : null,
    requestCars(staff),
    openAreas(staff),
    shellAreas(staff),
    mayRead(supabase, staff, "system", log, "system", "w"),
  ]);
  const origin = configuratorOrigin();
  const current = (path: string) => (changes === true && origin ? `${origin}${path}` : null);
  const names = namesFrom(cars.map);
  const failing = known(read.failing);
  const problems = known(read.open);
  const daily = known(read.daily);
  const alerts = known(read.alerts);
  const emails = known(read.emails);
  const nGen = known(read.nGen)?.data ?? null;

  const checks = daily && checkRows(daily, failing, names, dateIn("Africa/Cairo", now), CHECK_DAYS);
  const here = systemHref(tab);
  const lines: ListLine[] = wrongNow(failing ?? [], problems ?? [], names, now).map((l) => ({
    key: l.key,
    label: l.label,
    note: l.note,
    href: placeHref(l.place),
  }));
  if (nGen && nGen.questions.length > 0)
    lines.push({
      key: "sign-ins",
      count: nGen.questions.length,
      label: copy.now.signIns(nGen.questions.length),
      href: placeHref("sign-ins"),
    });
  if (emails?.paused)
    lines.push({
      key: "paused",
      label: copy.now.paused,
      href: placeHref("emails"),
      note: emails.until ? copy.figures.until(dayWords(emails.until)) : copy.figures.noEnd,
    });
  const whole = failing !== null && problems !== null && nGen !== null && emails !== null;

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-admin-ink-muted text-dense me-auto">{copy.viewOnly}</p>
        <Button asChild size="sm" variant="secondary" className="min-h-11">
          {/* A plain link: a full load, so everything is read again. */}
          <a href={here}>{copy.refresh}</a>
        </Button>
      </div>
      {read.failing === null ? <Notice retry={here}>{copy.downFailed}</Notice> : null}
      <Gap part={read.open} name={copy.parts.open} failed={copy.openFailed} here={here} />
      {cars.map.state === "ok" ? null : <Notice>{copy.namesFailed}</Notice>}

      <LineList
        title={copy.now.title}
        lines={lines}
        empty={whole ? copy.now.none : copy.now.unknown}
      />
      <Figures
        down={failing && failing.length}
        checks={checks}
        unread={alerts && alerts.filter((a) => !a.read).length}
        emails={emails}
      />

      <Tabs
        label={copy.tabs.label}
        tabs={TABS.map((id) => ({
          id,
          label: <span className="min-w-11 text-center">{copy.tabs[id]}</span>,
          href: systemHref(id),
        }))}
        current={tab}
        link={Link}
      />
      {tab === "configurators" ? (
        <>
          <Part id="checks">
            <Gap
              part={read.daily}
              name={copy.parts.checks}
              failed={copy.checks.failed}
              here={here}
            />
            {checks ? (
              <>
                <ChecksTable rows={checks} linked={cars.linked} days={CHECK_DAYS} />
                <p className="text-admin-ink-muted text-dense">{copy.checks.note}</p>
              </>
            ) : null}
          </Part>
          <Part id="speed">
            <ChartPanel id="system-speed" title={copy.speed.title} note={copy.speed.note}>
              {traffic?.state === "ok" ? (
                <Speed rows={traffic.data} query={week} />
              ) : traffic?.state === "failed" ? (
                <FailedLine>{copy.speed.failed}</FailedLine>
              ) : (
                <Line>{copy.speed.missing}</Line>
              )}
            </ChartPanel>
          </Part>
        </>
      ) : tab === "alerts" ? (
        <>
          {alerts ? (
            <AlertsTable rows={alertRows(alerts, now)} />
          ) : (
            <Notice retry={here}>{copy.alerts.failed}</Notice>
          )}
          <Part id="emails">
            <Gap
              part={read.emails}
              name={copy.parts.emails}
              failed={copy.emails.failed}
              here={here}
            />
            {emails ? <Emails emails={emails} change={current("/admin/settings")} /> : null}
          </Part>
        </>
      ) : (
        <Part id="sign-ins">
          <Gap part={read.nGen} name={copy.parts.nGen} failed={copy.nGen.failed} here={here} />
          {nGen ? (
            <NGen
              answer={nGen}
              clients={open.has("clients")}
              change={current("/admin/studio-access")}
              now={now}
            />
          ) : known(read.nGen) ? (
            <Notice>{copy.nGen.notHere}</Notice>
          ) : null}
        </Part>
      )}

      <Elsewhere
        links={[
          [copy.elsewhere.settings, current("/admin/settings")],
          [copy.elsewhere.access, current("/admin/studio-access")],
          // That page gives out a protected car's key, so it is for who reads Protection there.
          [
            copy.elsewhere.frames,
            areas.includes("protection") && origin ? `${origin}/admin/frames-test` : null,
          ],
        ]}
      />
    </>
  );
}

/** A part of a tab that a line of "Wrong now" can lead to. */
const Part = ({ id, children }: { id: Place; children: ReactNode }) => (
  <div id={id} className="flex scroll-mt-20 flex-col gap-4">
    {children}
  </div>
);

/** What is said in place of a part that couldn't be read, or that the database can't give yet. */
function Gap({
  part,
  name,
  failed,
  here,
}: {
  part: unknown;
  name: string;
  failed: string;
  here: string;
}) {
  if (part === null) return <Notice retry={here}>{failed}</Notice>;
  return part === "missing" ? <Notice>{copy.missing(name)}</Notice> : null;
}

const known = <T,>(part: Answer<T>): T | null => (part === "missing" ? null : part);

function Figures({
  down,
  checks,
  unread,
  emails,
}: {
  down: number | null;
  checks: readonly CheckRow[] | null;
  unread: number | null;
  emails: AlertEmails | null;
}) {
  const f = copy.figures;
  const all = checks?.reduce((n, r) => n + r.checks, 0) ?? 0;
  const failed = checks?.reduce((n, r) => n + r.failed, 0) ?? 0;
  const on = emails?.recipients.filter((r) => r.on).length ?? 0;
  return (
    <FigureRow>
      <KpiCard
        label={f.down}
        value={down === null ? f.missing : num(down)}
        meta={down === null ? f.failed : checks ? f.of(checks.length) : undefined}
        tone={down ? "error" : "neutral"}
      />
      <KpiCard
        label={f.passed(CHECK_DAYS)}
        value={all > 0 ? `${Math.floor((1000 * (all - failed)) / all) / 10}%` : f.missing}
        meta={checks ? f.checks(all) : f.failed}
      />
      <KpiCard
        label={f.unread}
        value={unread === null ? f.missing : num(unread)}
        meta={unread === null ? f.failed : f.unreadNote}
      />
      <KpiCard
        label={f.emails}
        value={emails ? (emails.paused ? f.paused : f.on) : f.missing}
        meta={
          !emails
            ? f.failed
            : emails.paused
              ? emails.until
                ? f.until(dayWords(emails.until))
                : f.noEnd
              : f.people(on)
        }
        tone={emails?.paused ? "warning" : "neutral"}
      />
    </FigureRow>
  );
}

function Emails({ emails, change }: { emails: AlertEmails; change: string | null }) {
  const c = copy.emails;
  const { recipients, kinds } = emails;
  const shown = recipients.flatMap((r) =>
    r.address === null
      ? []
      : [
          {
            address: r.address,
            state: r.on ? ("on" as const) : r.left ? ("left" as const) : ("off" as const),
            about: r.on ? (r.kinds?.map((k) => c.names[k] ?? k).join(", ") ?? c.every) : c.nothing,
          },
        ],
  );
  const off = Object.keys(c.names).filter((k) => kinds[k] === false);
  const hidden = recipients.length > 0 && shown.length === 0;
  return (
    <>
      {hidden ? (
        <Panel title={c.title}>
          <p>{c.hidden(recipients.length)}</p>
          <Quiet>{c.hiddenNote(recipients.filter((r) => r.on).length)}</Quiet>
        </Panel>
      ) : (
        <RecipientsTable rows={shown} />
      )}
      <Panel title={c.what}>
        <div className="flex flex-wrap items-center gap-3">
          <p className={`me-auto ${emails.paused ? "text-admin-warning font-semibold" : ""}`}>
            {emails.paused ? c.paused(emails.until && dayWords(emails.until)) : c.on}
          </p>
          {change ? <CurrentAdminLink href={change}>{c.change}</CurrentAdminLink> : null}
        </div>
        <ul className="grid gap-x-6 sm:grid-cols-2">
          {Object.entries(c.names).map(([kind, name]) => (
            <li
              key={kind}
              className="border-admin-line flex min-h-11 items-center justify-between gap-3 border-t"
            >
              <span className="min-w-0">{name}</span>
              <span className={off.includes(kind) ? "text-admin-ink-muted" : "font-semibold"}>
                {off.includes(kind) ? c.states.off : c.states.on}
              </span>
            </li>
          ))}
        </ul>
        <Quiet>{c.server}</Quiet>
      </Panel>
    </>
  );
}

function NGen({
  answer,
  clients,
  change,
  now,
}: {
  answer: SignInsAnswer;
  clients: boolean;
  change: string | null;
  now: Date;
}) {
  const c = copy.nGen;
  const { counts } = answer;
  const rules = clientRows(answer, clients);
  return (
    <>
      <LineList title={c.check} lines={questionLines(answer, now)} empty={c.checkNone} />
      <div className="text-dense flex flex-wrap items-center gap-3">
        <p className="text-admin-ink-muted me-auto">
          {[
            c.counts(counts.signed_in, counts.refused),
            answer.sign_ins.length >= 200 ? c.newest : null,
            answer.emails ? null : c.hidden,
          ]
            .filter(Boolean)
            .join(" ")}
        </p>
        {change ? <CurrentAdminLink href={change}>{c.answer}</CurrentAdminLink> : null}
      </div>
      <SignInsTable rows={signInRows(answer, clients, now)} />
      {answer.names ? (
        <CountriesTable rows={rules} />
      ) : (
        <Panel title={c.countries}>
          <p>
            {c.ruled(
              answer.clients.filter((o) => o.countries.length > 0).length,
              answer.clients.length,
            )}
          </p>
        </Panel>
      )}
      <p className="text-admin-ink-muted text-dense">{c.countriesNote}</p>
    </>
  );
}

function Elsewhere({ links }: { links: readonly (readonly [string, string | null])[] }) {
  const lines = links.flatMap(([label, href]) =>
    href ? [{ key: href, label, href, outside: true }] : [],
  );
  return lines.length > 0 ? <LineList title={copy.elsewhere.title} lines={lines} /> : null;
}
