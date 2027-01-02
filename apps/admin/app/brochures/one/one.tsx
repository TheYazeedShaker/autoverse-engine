import { Button } from "@autoverse/ui";
import { Suspense, type ReactNode } from "react";
import Link from "../../../components/link";
import { Failure } from "../../../components/read-failure";
import { AreaSkeleton } from "../../../components/shell/area-skeleton";
import { requestLogger, serverClient } from "../../../lib/auth/server";
import type { StaffMember } from "../../../lib/auth/decide";
import { readOpenList } from "../../../lib/brochures/open-list";
import { liveConfig } from "../../../lib/live/read";
import { dateIn } from "../../../lib/overview/figures";
import { RECORD } from "../../../lib/shell/shapes";
import { Panel } from "../../analytics/parts";
import { Badge } from "../../leads/badge";
import { loadBrochures } from "../load";
import { brochureHref, draftHref, type BrochureIds } from "../query";
import { oneCopy as copy } from "./copy";
import { BrochureForms, BrochureHistory } from "./forms";
import { readStored } from "./read";
import { readDraft, type DraftAnswer } from "./server";
import type { OnPage } from "./shape";
import {
  changedSince,
  clockOf,
  dayOf,
  nowWords,
  oneOf,
  priceWords,
  quoted,
  showsNow,
  sitePageOf,
  TONES,
} from "./view";

// One brochure's page (A26): what everybody sees at its address now, the draft and what stops it, what it says about
// buying the car, and who did what. Publishing, putting back and taking down are the owner's and operations'. Its words
// and pictures are still changed in the current admin.

const QUIET = "text-admin-ink-muted";
const NEW_TAB = { target: "_blank", rel: "noopener noreferrer" } as const;

interface Props {
  ids: BrochureIds;
  staff: StaffMember;
  /** The draft's link couldn't be made a moment ago. */
  noDraft: boolean;
}

export function OneBrochure(props: Props) {
  return (
    <div className="flex max-w-320 flex-col gap-4">
      <Link
        href="/brochures"
        className="admin-link text-dense flex min-h-11 min-w-11 items-center self-start"
      >
        {copy.back}
      </Link>
      <Suspense
        key={brochureHref(props.ids)}
        fallback={<AreaSkeleton area="brochures" label={copy.loading} parts={RECORD} />}
      >
        <Loaded {...props} />
      </Suspense>
    </div>
  );
}

async function Loaded({ ids, staff, noDraft }: Props) {
  const [supabase, log] = [await serverClient(), await requestLogger()];
  const [page, read, open, answer] = await Promise.all([
    // Its name, its links and whether there is one at all, as the list has it.
    loadBrochures(staff, { figures: false, everywhere: true }),
    readStored(supabase, ids, log),
    readOpenList(log),
    readDraft(liveConfig(), ids, log),
  ]);
  const href = brochureHref(ids);
  const line = typeof page === "string" ? null : page.lines.find((l) => l.pageHref === href);
  const failed = typeof page === "string" ? page : read.kind !== "ok" ? read.kind : null;
  if (failed || !line || read.kind !== "ok")
    return (
      <Failure
        kind={failed ?? "not_found"}
        words={copy.failures}
        retry={href}
        back={{ label: copy.back, href: "/brochures" }}
      />
    );

  const stored = read.data;
  const site = Array.isArray(open)
    ? sitePageOf(open, ids, [
        stored.page.page_brand,
        answer.kind === "ok" ? answer.draft.page_brand : null,
        line.openHref?.split("/").at(-2),
      ])
    : undefined;
  const car = `${line.name}, ${line.marketName}`;
  const of = oneOf({ ids, car, stored, answer, site });
  const shows = showsNow(stored.page.state, site);
  const changed = changedSince(stored, answer);
  const today = dateIn("Africa/Cairo", new Date());
  const { agreement, under_way: underWay } = stored;
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="text-lg font-semibold break-words">{line.name}</h2>
        <span className={`${QUIET} text-dense`}>{`${line.brandName}, ${line.marketName}`}</span>
        <Badge tone={TONES[shows]}>{copy.states[shows]}</Badge>
      </div>

      <Panel id="brochure-now" title={copy.now.title}>
        <div className="flex flex-col gap-3 px-4 py-4">
          <p>{nowWords(shows, stored)}</p>
          {changed ? <p>{copy.now.changed(dayOf(changed))}</p> : null}
          {underWay ? (
            <div role="status" className="bg-admin-well flex flex-col gap-3 rounded-lg px-4 py-3">
              <p>
                {copy.underWay.text(
                  underWay.by ?? copy.history.somebody,
                  clockOf(underWay.asked_at),
                )}
              </p>
              <Button asChild size="sm" variant="secondary" className="min-h-11 self-start">
                {/* Reads the page again. */}
                <a href={href}>{copy.underWay.again}</a>
              </Button>
            </div>
          ) : null}
          {noDraft ? (
            <p role="alert" className="text-admin-error">
              {copy.now.noDraft}
            </p>
          ) : null}
          <BrochureForms of={of} today={today} />
          <div className="flex flex-wrap gap-2">
            {answer.kind === "ok" && answer.draft.can_preview ? (
              <Out href={draftHref(ids)}>{copy.now.seeDraft}</Out>
            ) : null}
            {line.openHref ? <Out href={line.openHref}>{copy.now.open}</Out> : null}
            {line.edit ? <Out href={line.edit.href}>{copy.now.edit}</Out> : null}
          </div>
          {answer.kind === "ok" && answer.draft.can_preview ? (
            <p className={`${QUIET} text-xs`}>{copy.now.draftNote}</p>
          ) : null}
          {stored.can_publish ? null : <p className={QUIET}>{copy.now.notYours}</p>}
          {agreement ? (
            <p className={`${QUIET} break-words`}>
              {copy.now.agreement(
                agreement.agreed_by,
                dayOf(agreement.agreed_on),
                agreement.kept_at,
              )}
            </p>
          ) : null}
        </div>
      </Panel>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel id="brochure-check" title={copy.check.title}>
          <Check answer={answer} />
        </Panel>
        {answer.kind === "ok" && answer.draft.on_page ? (
          <Panel id="brochure-buying" title={copy.buying.title} note={copy.buying.note}>
            <Buying page={answer.draft.on_page} />
          </Panel>
        ) : null}
      </div>

      <Panel id="brochure-history" title={copy.history.title}>
        {stored.history.length > 0 ? (
          <BrochureHistory of={of} today={today} steps={stored.history} />
        ) : (
          <p className={`${QUIET} px-4 py-4`}>{copy.history.none}</p>
        )}
      </Panel>
    </>
  );
}

const Out = ({ href, children }: { href: string; children: string }) => (
  <Button asChild size="sm" variant="secondary" className="min-h-11">
    <a href={href} {...NEW_TAB}>
      {children}
    </a>
  </Button>
);

function Check({ answer }: { answer: DraftAnswer }) {
  const c = copy.check;
  const body = (children: ReactNode) => (
    <div className="flex flex-col gap-3 px-4 py-4">{children}</div>
  );
  if (answer.kind !== "ok") return body(<p>{c[answer.kind]}</p>);
  const { problems, notes, on_page: page, can_publish: here } = answer.draft;
  return body(
    <>
      {problems.length > 0 ? (
        <Sentences title={c.problems} of={problems} />
      ) : (
        <p>{page ? c.ready : c.noPrices}</p>
      )}
      {notes.length > 0 ? <Sentences title={c.notes} of={notes} /> : null}
      {here ? null : <p className={QUIET}>{c.notMoved}</p>}
    </>,
  );
}

const Sentences = ({ title, of }: { title: string; of: readonly string[] }) => (
  <div>
    <p className="font-semibold">{title}</p>
    <ul className="list-disc ps-5">
      {of.map((s) => (
        <li key={s} className="break-words">
          {s}
        </li>
      ))}
    </ul>
  </div>
);

function Buying({ page }: { page: OnPage }) {
  const b = copy.buying;
  const rows: [string, string][] = [
    [b.line, page.says.length > 0 ? quoted(page.says) : b.nothing],
    [b.button, page.button ?? b.noButton],
    ...page.prices.map((p): [string, string] => [
      b.price(p.trim),
      priceWords(p.amount, page.currency),
    ]),
  ];
  return (
    <dl className="divide-admin-line divide-y px-4">
      {rows.map(([label, value]) => (
        <div key={label} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2">
          <dt className={QUIET}>{label}</dt>
          <dd className="break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
