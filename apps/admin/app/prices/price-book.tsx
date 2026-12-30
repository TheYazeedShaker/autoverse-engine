import { AreaSkeleton } from "../../components/shell/area-skeleton";
import { Suspense } from "react";
import { ClientLinks } from "../../components/client-links";
import { MarketNote } from "../../components/market-note";
import { Failure } from "../../components/read-failure";
import type { StaffMember } from "../../lib/auth/decide";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { readPlans } from "../../lib/commercial/plans-read";
import { openAreas } from "../../lib/shell/open-areas";
import { Panel } from "../analytics/parts";
import { loadRecords } from "../clients/records";
import { pricesCopy as copy } from "./copy";
import { ExceptionsTable } from "./exceptions-table";
import { readPriceBook } from "./read";
import { clientsOf, exceptionLines, usedFor } from "./uses";
import { priceGroups, type PriceItem, type PriceValue } from "./words";

// The price book (A20, view only), built from the system's own pieces: no approved design exists (D10).
// One panel per group. Only the money roles read this area; our own and the bank details come from the
// database for owner and finance alone.

type Shared = { records: ReturnType<typeof loadRecords>; linked: Promise<boolean> };

export function PriceBook({ staff }: { staff: StaffMember }) {
  // Asked once, for the book's "Now" lines and the exceptions. The prices don't wait for either.
  const records = loadRecords(staff);
  const linked = openAreas(staff).then((open) => open.has("clients"));
  return (
    <>
      <Suspense>
        <MarketNote staff={staff}>{copy.everyMarket}</MarketNote>
      </Suspense>
      <Suspense
        fallback={<AreaSkeleton area="prices" label={copy.loading} parts={["line", "panels"]} />}
      >
        <Book records={records} linked={linked} />
      </Suspense>
      <Suspense
        fallback={<AreaSkeleton area="prices" label={copy.exceptions.loading} parts={["table"]} />}
      >
        <Exceptions records={records} linked={linked} />
      </Suspense>
    </>
  );
}

async function Book(shared: Shared) {
  const read = await readPriceBook(await serverClient(), await requestLogger());
  if (read.kind !== "ok") return <Failure kind={read.kind} words={copy.failures} retry="/prices" />;
  const line = "text-admin-ink-muted text-dense";
  if (read.data.length === 0) return <p className={line}>{copy.empty}</p>;
  return (
    <>
      <p className={line}>{copy.viewOnly}</p>
      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
        {priceGroups(read.data).map((g) => (
          <Panel
            key={g.name}
            id={`prices-${g.name.toLowerCase().replaceAll(" ", "-")}`}
            title={g.name}
          >
            <dl>
              {g.items.map((item) => (
                <Item key={item.key} item={item} shared={shared} />
              ))}
            </dl>
          </Panel>
        ))}
      </div>
    </>
  );
}

function Item({ item: { key, label, value }, shared }: { item: PriceItem; shared: Shared }) {
  const short = value.kind === "figure";
  const use = usedFor(key);
  return (
    <div
      className={`border-admin-line border-b px-4 py-2 last:border-b-0 ${short ? "grid grid-cols-[1fr_auto] items-baseline gap-x-3" : ""}`}
    >
      <dt className={`min-w-0 break-words ${short ? "" : "font-semibold"}`}>{label}</dt>
      <dd className={short ? "shrink-0 text-end font-semibold tabular-nums" : "min-w-0 pt-1"}>
        <Value value={value} />
      </dd>
      {use ? (
        <dd className="text-admin-ink-muted col-span-full text-xs">
          {copy.usedFor(use)}
          <Suspense>
            <Now of={key} {...shared} />
          </Suspense>
        </dd>
      ) : null}
    </div>
  );
}

/** The clients a figure is about today, when there are any. */
async function Now({ of, records, linked }: Shared & { of: string }) {
  const read = await records;
  const clients = read.kind === "ok" ? clientsOf(of, read.data.records) : [];
  return clients.length > 0 ? (
    <span className="text-admin-ink block py-3">
      {copy.now}
      <ClientLinks clients={clients} linked={await linked} />
    </span>
  ) : null;
}

async function Exceptions({ records, linked }: Shared) {
  const [read, plans] = await Promise.all([
    records,
    readPlans(await serverClient(), await requestLogger()),
  ]);
  const c = copy.exceptions;
  if (read.kind !== "ok")
    return (
      <Failure
        kind={read.kind}
        words={{ missing: c.failed, refused: c.failed, not_found: c.failed, failed: c.failed }}
        retry="/prices"
      />
    );
  const { unread, elsewhere } = read.data;
  const notes = [
    plans.kind === "ok" ? null : c.noPlans,
    unread > 0 ? c.unread(unread) : null,
    elsewhere > 0 ? c.elsewhere(elsewhere) : null,
  ].filter(Boolean);
  return (
    <>
      <ExceptionsTable
        lines={exceptionLines(read.data.records, plans.kind === "ok" ? plans.data : null)}
        linked={await linked}
      />
      {notes.length > 0 ? (
        <p className="text-admin-ink-muted text-dense">{notes.join(" ")}</p>
      ) : null}
    </>
  );
}

function Value({ value }: { value: PriceValue }) {
  switch (value.kind) {
    case "figure":
      return value.text;
    case "hidden":
      return <span className="text-admin-ink-muted">{copy.hidden}</span>;
    case "packs":
      return (
        <ul className="flex flex-col gap-1">
          {value.rows.map((r) => (
            <li key={r.tokens} className="flex justify-between gap-3 tabular-nums">
              <span>{r.tokens} tokens</span>
              <b>{r.price}</b>
            </li>
          ))}
        </ul>
      );
    case "details":
      return value.rows.length === 0 ? (
        <span className="text-admin-ink-muted">{copy.notSet}</span>
      ) : (
        <ul className="flex flex-col gap-1">
          {value.rows.map((r) => (
            <li key={r.name} className="flex flex-wrap justify-between gap-x-3">
              <span className="text-admin-ink-muted">{r.name}</span>
              <span className="min-w-0 break-words">{r.text}</span>
            </li>
          ))}
        </ul>
      );
  }
}
