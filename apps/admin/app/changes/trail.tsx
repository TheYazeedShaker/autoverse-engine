import { AreaSkeleton } from "../../components/shell/area-skeleton";
import { Button, TextField } from "@autoverse/ui";
import Form from "next/form";
import { FormGoing } from "../../components/form-going";
import Link from "../../components/link";
import { Fragment, Suspense, type ReactNode } from "react";
import { NameLink } from "../../components/name-link";
import type { StaffMember } from "../../lib/auth/decide";
import { requestCars } from "../../lib/cars/car-map";
import { openAreas } from "../../lib/shell/open-areas";
import { requestClients } from "../clients/request";
import { AREA_LABELS } from "../../lib/auth/roles";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { changeLine } from "../../lib/overview/words";
import { subjectsOf, type Names } from "./subject";
import { changesCopy as copy } from "./copy";
import { details } from "./details";
import { changesHref, RECORDED_AREAS, TIME_ZONE, type ChangesQuery } from "./query";
import { readTrail } from "./read";

// The approved System design's "Audit trail" panel, as a page: a line per change with its number and
// time beside it. The filters are a GET form and the pages are links, so everything works before any
// script runs and no filter is kept anywhere but the address. Nothing here can change or export a row.

const PANEL = "admin-card border-admin-line text-dense rounded-lg border";

const when = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function AuditTrail({ query, staff }: { query: ChangesQuery; staff: StaffMember }) {
  const said = { dates: copy.badDates, range: copy.badRange, area: copy.badArea };
  return (
    <>
      <p className="text-admin-ink-muted text-dense">{copy.about}</p>
      <Form
        action="/changes"
        aria-label={copy.filters}
        className={`${PANEL} flex flex-wrap items-end gap-3 px-4 py-4`}
        // A new set of filters is a new form, so its fields start from the address. Its key and the list's
        // must differ: React draws one of two siblings with the same key twice.
        key={`filters ${changesHref(query)}`}
      >
        <FormGoing />
        <TextField
          className="max-sm:w-full"
          label={copy.from}
          type="date"
          name="from"
          defaultValue={query.from}
          required
        />
        <TextField
          className="max-sm:w-full"
          label={copy.to}
          type="date"
          name="to"
          defaultValue={query.to}
          required
        />
        <div className="flex flex-col gap-1.5 max-sm:w-full">
          <label htmlFor="changes-area" className="text-fg text-sm font-medium">
            {copy.area}
          </label>
          {/* Native, drawn like TextField: the library's Select paints its list white in both themes. */}
          <select
            id="changes-area"
            name="area"
            defaultValue={query.area ?? ""}
            className="bg-field text-on-field border-fg-muted focus-visible:outline-focus-ring h-12 w-full rounded-md border px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <option value="">{copy.allAreas}</option>
            {RECORDED_AREAS.map((area) => (
              <option key={area} value={area}>
                {AREA_LABELS[area]}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" className="h-12">
          {copy.show}
        </Button>
        <Button asChild variant="ghost" className="h-12">
          <Link href="/changes">{copy.clear}</Link>
        </Button>
      </Form>
      {query.problems.length > 0 ? (
        <p role="status" className="text-admin-warning text-dense">
          {query.problems.map((p) => said[p]).join(" ")}
        </p>
      ) : null}
      <Suspense
        key={`list ${changesHref(query, query.before ?? undefined)}`}
        fallback={<AreaSkeleton area="changes" label={copy.loading} parts={["table"]} />}
      >
        <Rows query={query} staff={staff} />
      </Suspense>
    </>
  );
}

function Panel({ children }: { children: ReactNode }) {
  return (
    <section aria-labelledby="audit-trail" className={`${PANEL} min-w-0`}>
      <h2 id="audit-trail" className="border-admin-line border-b px-4 py-3 font-semibold">
        {copy.title}
      </h2>
      {children}
    </section>
  );
}

/** The names and pages of what was changed. Without them the trail still stands, in the log's words. */
async function readNames(staff: StaffMember): Promise<Names> {
  const [open, { map, linked }] = await Promise.all([openAreas(staff), requestCars(staff)]);
  const clients = open.has("clients") ? await requestClients() : null;
  return {
    map,
    linked,
    staff: open.has("staff"),
    clients: clients?.kind === "ok" ? new Map(clients.data.map((c) => [c.org_id, c.name])) : null,
  };
}

async function Rows({ query, staff }: { query: ChangesQuery; staff: StaffMember }) {
  const [trail, names] = await Promise.all([
    readTrail(await serverClient(), query, await requestLogger()),
    readNames(staff),
  ]);
  if (trail.state !== "ok") {
    return (
      <Panel>
        <div role="alert" className="flex flex-wrap items-center gap-3 px-4 py-4">
          <p className={trail.state === "failed" ? "text-admin-error" : "text-admin-ink-muted"}>
            {copy[trail.state]}
          </p>
          {trail.state === "failed" ? (
            <Button asChild variant="secondary" className="min-h-11">
              {/* A plain link: a full load, so the read really runs again. */}
              <a href={changesHref(query, query.before ?? undefined)}>{copy.retry}</a>
            </Button>
          ) : null}
        </div>
      </Panel>
    );
  }
  const last = trail.rows.at(-1);
  return (
    <>
      <Panel>
        {trail.rows.length === 0 ? (
          <p className="text-admin-ink-muted px-4 py-4">{copy.empty}</p>
        ) : (
          <ol className="divide-admin-line flex flex-col divide-y px-4">
            {trail.rows.map((row) => {
              const line = changeLine(row);
              const { who, what } = line;
              const subjects = subjectsOf(row, line, names);
              const did = details(row);
              return (
                <li key={row.id} className="flex gap-x-3 gap-y-1 py-2 max-md:flex-col">
                  <span className="text-admin-ink-muted shrink-0 text-xs leading-5 tabular-nums md:w-48">
                    {`#${row.id} · `}
                    {row.at ? (
                      <time dateTime={row.at}>{when.format(new Date(row.at))}</time>
                    ) : (
                      copy.noTime
                    )}
                  </span>
                  <span className="min-w-0 wrap-anywhere">
                    {subjects.length > 0 ? `${what} — ` : `${what} `}
                    {subjects.map((s, i) => (
                      <Fragment key={`${i} ${s.name}`}>
                        {i > 0 ? "· " : null}
                        <NameLink inLine name={s.name} href={s.href} />{" "}
                      </Fragment>
                    ))}
                    <span className="text-admin-ink-muted">{`· ${who}`}</span>
                    {did.length > 0 ? (
                      <span className="text-admin-ink-muted block text-xs">{did.join(" · ")}</span>
                    ) : null}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </Panel>
      {query.before || trail.more ? (
        <nav aria-label={copy.pages} className="flex justify-end gap-2">
          {query.before ? (
            <Button asChild variant="secondary" className="min-h-11">
              <Link href={changesHref(query)}>{copy.newest}</Link>
            </Button>
          ) : null}
          {trail.more && last ? (
            <Button asChild variant="secondary" className="min-h-11">
              <Link href={changesHref(query, last.id)}>{copy.older}</Link>
            </Button>
          ) : null}
        </nav>
      ) : null}
    </>
  );
}
