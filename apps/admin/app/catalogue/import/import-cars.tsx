import { Button } from "@autoverse/ui";
import Link from "next/link";
import { Suspense } from "react";
import { requestLogger, serverClient } from "../../../lib/auth/server";
import { CELL, HEAD, NUMBER } from "../../analytics/parts";
import { carsHref, IMPORT_HREF } from "../query";
import { readImport, type ImportAnswer } from "../read";
import { Panel, Quiet } from "../view-parts";
import { importCopy as copy } from "./copy";
import { ApproveButton, CheckButton } from "./import-buttons";

// Bringing today's cars in (A11): an owner asks for a check, reads its report, and imports exactly that.
// The page doesn't watch the check: it says how long it takes, and reads again when asked.

const CARD = "admin-card border-admin-line text-dense rounded-lg border px-4 py-4";

export function ImportCars() {
  return (
    <>
      <Link
        href={carsHref({})}
        prefetch={false}
        className="admin-link text-dense flex min-h-11 w-fit min-w-11 items-center"
      >
        {copy.back}
      </Link>
      <h2 className="text-lg font-semibold">{copy.title}</h2>
      <p className="text-admin-ink-muted text-dense">{copy.line}</p>
      <Suspense
        fallback={
          <p role="status" className={`${CARD} text-admin-ink-muted`}>
            {copy.loading}
          </p>
        }
      >
        <Newest />
      </Suspense>
    </>
  );
}

async function Newest() {
  const read = await readImport(await serverClient(), await requestLogger());
  if (read.kind !== "ok") {
    const words = { missing: copy.notReady, refused: copy.refused }[read.kind as string];
    return (
      <div role="alert" className={`${CARD} flex flex-wrap items-center gap-3`}>
        <p className="me-auto">{words ?? copy.failed}</p>
        {words ? null : <Reload label={copy.retry} />}
      </div>
    );
  }
  return <Check check={read.data} />;
}

/** A plain link: a full load, so the read really runs again. */
const Reload = ({ label }: { label: string }) => (
  <Button asChild variant="secondary" className="min-h-11 w-fit">
    <a href={IMPORT_HREF}>{label}</a>
  </Button>
);

const when = (at: string) =>
  new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Cairo",
  }).format(new Date(at));

export function Check({ check }: { check: ImportAnswer }) {
  if (!check) {
    return (
      <section className={`${CARD} flex flex-col gap-3`}>
        <p>{copy.none}</p>
        <CheckButton again={false} />
      </section>
    );
  }
  const { status, report } = check;
  if (status === "checking") {
    return (
      <section className={`${CARD} flex flex-col gap-3`}>
        <p role="status">{copy.checking}</p>
        <Reload label={copy.refresh} />
      </section>
    );
  }
  const words =
    status === "failed"
      ? (copy.failure[check.reason ?? ""] ?? copy.failureOther)
      : status === "imported" && check.approved_at
        ? copy.imported(when(check.approved_at), check.approved_by)
        : status === "ready"
          ? copy.ready
          : copy.empty;
  return (
    <>
      <section className={`${CARD} flex flex-col gap-3`}>
        <div>
          <p className={status === "failed" ? "text-admin-error font-semibold" : "font-semibold"}>
            {words}
          </p>
          {check.checked_at ? (
            <Quiet>{copy.checked(when(check.checked_at), check.requested_by)}</Quiet>
          ) : null}
        </div>
        <div className="flex flex-wrap items-start gap-2">
          {status === "ready" && check.plan_name ? (
            <ApproveButton id={check.id} planName={check.plan_name} />
          ) : null}
          <CheckButton again />
        </div>
      </section>
      {report ? <Report report={report} /> : null}
    </>
  );
}

function Report({ report }: { report: NonNullable<NonNullable<ImportAnswer>["report"]> }) {
  const c = copy.counts;
  const lists = Object.entries(copy.lists) as [keyof typeof copy.lists, string][];
  return (
    <>
      <Panel title={c.title}>
        <table className="-mx-4 border-collapse">
          <thead>
            <tr className="border-admin-line border-b">
              <td className={HEAD} />
              {[c.found, c.added, c.changed, c.same, c.left].map((label, i) => (
                <th
                  key={label}
                  scope="col"
                  className={`${HEAD} ${NUMBER} ${i === 2 || i === 3 ? "max-sm:hidden" : ""}`}
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Object.entries(report.counts).map(([kind, n]) => {
              const left = Math.max(0, n.found - n.added - n.changed - n.same);
              return (
                <tr key={kind} className="border-admin-line border-b last:border-b-0">
                  <th scope="row" className={`${CELL} text-start font-normal`}>
                    {copy.kinds[kind] ?? kind}
                  </th>
                  {[n.found, n.added, n.changed, n.same, left].map((value, i) => (
                    <td
                      key={i}
                      className={`${CELL} ${NUMBER} ${i === 2 || i === 3 ? "max-sm:hidden" : ""}`}
                    >
                      {value.toLocaleString("en")}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </Panel>
      {lists.map(([key, title]) =>
        report[key].length === 0 ? null : (
          <Panel key={key} title={title} note={String(report[key].length)}>
            <ul className="flex list-disc flex-col gap-1.5 ps-5">
              {report[key].map((line, i) => (
                <li key={i} className="wrap-anywhere">
                  {line}
                </li>
              ))}
            </ul>
          </Panel>
        ),
      )}
    </>
  );
}
