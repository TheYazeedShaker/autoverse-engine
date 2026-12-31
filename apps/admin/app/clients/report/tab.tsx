import { Button } from "@autoverse/ui";

import Link from "../../../components/link";
import { Failure } from "../../../components/read-failure";
import { requestLogger, serverClient } from "../../../lib/auth/server";
import { dateIn } from "../../../lib/overview/figures";
import { Panel } from "../../analytics/parts";
import { reportCopy as copy } from "./copy";
import { ReportForms } from "./forms";
import { firstDay, monthName, monthYear, pickMonth, type PickedMonth } from "./month";
import { readReport } from "./read";
import { Report } from "./report";
import type { ReportToCheck } from "./shape";
import { soFar, storyOf } from "./story";
import { dayOf, openEmail, reportHref, standingOf, whyNot } from "./view";

// One client's monthly report, on its page: what we do to it, the email that carries it, and the report itself as the
// client will see it.

const c = copy.check;

export function MonthNav({ at, href }: { at: PickedMonth; href: (month: string) => string }) {
  const step = "admin-link text-dense flex min-h-11 min-w-11 items-center";
  return (
    <nav aria-label={copy.months} className="flex flex-wrap items-center gap-x-4">
      {at.earlier ? (
        <Link href={href(at.earlier)} className={step}>
          {copy.earlier(monthName(at.earlier))}
        </Link>
      ) : null}
      <h3 className="text-base font-semibold">{monthYear(at.month)}</h3>
      {at.later ? (
        <Link href={href(at.later)} className={step}>
          {copy.later(monthName(at.later))}
        </Link>
      ) : null}
    </nav>
  );
}

export async function ReportTab({ id, month: asked }: { id: string; month: unknown }) {
  const today = dateIn("Africa/Cairo", new Date());
  const at = pickMonth(asked, today);
  const read = await readReport(await serverClient(), id, at.month, await requestLogger());
  return (
    <>
      <MonthNav at={at} href={(month) => reportHref(id, month)} />
      {read.kind === "ok" ? (
        <Checked r={read.data} month={at.month} today={today} />
      ) : (
        <Failure kind={read.kind} words={copy.failures} retry={reportHref(id, at.month)} />
      )}
    </>
  );
}

function Checked({ r, month, today }: { r: ReportToCheck; month: string; today: string }) {
  const figures = r.ready ? r.figures : soFar(r.figures);
  const story = storyOf(firstDay(month), figures);
  const name = monthName(month);
  const [sent, not] = [r.state === "sent", whyNot(r)];
  const email = r.may_change ? openEmail(r.send, new Date().getTime()) : null;
  const send = r.may_change && r.ready && not === null && email === null;
  const something = r.figures.cars !== null || r.figures.ngen !== null;
  const waiting = ["asked", "taken", "unknown"].includes(r.send?.state ?? "");
  const muted = "text-admin-ink-muted";
  return (
    <>
      <Panel id="report-check" title={c.title}>
        <div className="flex flex-col gap-3 px-4 py-4">
          <p>
            {waiting
              ? c.waiting(standingOf({ ...r, send_state: r.send?.state ?? null }, r.ready).label)
              : sent
                ? c.sent(r.sent_at ? dayOf(r.sent_at) : "", r.sent_by)
                : !r.ready
                  ? c.running(name)
                  : (not ?? c.draft)}
          </p>
          {sent && r.send?.state === "sent" ? (
            <p className={`${muted} break-words`}>
              {c.lastTo(r.send.sent_to, r.send.link_ends_at && dayOf(r.send.link_ends_at))}
            </p>
          ) : null}
          {sent && not ? <p className={muted}>{not}</p> : null}
          {!r.ready && not ? <p className={muted}>{not}</p> : null}
          {r.may_change ? null : <p className={muted}>{c.notYours}</p>}
          {r.note || sent || !r.gets_report ? null : <p className={muted}>{c.noNote}</p>}
          <ReportForms
            of={{
              client: r.client,
              month,
              firstDay: r.month,
              monthName: name,
              note: r.note,
              updatedAt: r.updated_at,
              addresses: r.addresses,
              mark: r.figures_mark,
              subject: story.subject,
              lines: story.lines,
              sent,
              may: { note: r.may_change && r.gets_report && !sent, send },
              email,
            }}
          />
        </div>
      </Panel>
      {something ? (
        <>
          {r.ready ? <Email client={r.client.name} month={name} {...story} /> : null}
          <section
            aria-label={copy.preview}
            className="border-admin-line overflow-hidden rounded-lg border"
          >
            <Report
              client={r.client.name}
              month={r.month}
              note={r.note}
              figures={figures}
              preparedAt={r.sent_at ?? new Date().toISOString()}
              upTo={r.ready ? undefined : Number(today.slice(8, 10))}
            />
          </section>
        </>
      ) : null}
    </>
  );
}

/** What the configurator server emails: these lines, around them the same words (its docs/new-admin.md). */
function Email({
  client,
  month,
  subject,
  lines,
}: {
  client: string;
  month: string;
  subject: string;
  lines: string[];
}) {
  const e = copy.email;
  return (
    <Panel id="report-email" title={e.title}>
      <div className="flex flex-col gap-3 px-4 py-4 break-words">
        <p>
          <span className="text-admin-ink-muted">{e.subject}: </span>
          <b className="font-semibold">{subject}</b>
        </p>
        <p>{e.hello(client)}</p>
        <p>{e.intro(month)}</p>
        <ul className="flex list-disc flex-col gap-1 ps-5">
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        {/* Off, and says why: the link's key is made when the email leaves, and we keep only its hash. */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button disabled className="min-h-11" aria-describedby="report-email-off">
            {e.button(month)}
          </Button>
          <p
            id="report-email-off"
            className="border-admin-line min-w-0 basis-64 grow border-s-2 ps-3"
          >
            {e.off}
          </p>
        </div>
        <p className="text-admin-ink-muted text-xs">{e.link}</p>
        <p className="text-admin-ink-muted text-xs">{e.reply}</p>
      </div>
    </Panel>
  );
}
