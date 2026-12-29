import { Suspense } from "react";
import { MarketNote } from "../../components/market-note";
import { Failure, Loading } from "../../components/read-failure";
import type { StaffMember } from "../../lib/auth/decide";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { dateIn } from "../../lib/overview/figures";
import { ClientsTable } from "./clients-table";
import { clientsCopy as copy } from "./copy";
import { readClients } from "./read";
import { summary, toItem } from "./words";

// The clients (A16, view only): one row per organisation, its brands inside it, as the approved Brands
// design lists brands. Of that design, what no read gives per client stays out: markets, surfaces and
// last week's leads; so does "New brand", which waits for the writes.

export function Clients({ staff }: { staff: StaffMember }) {
  return (
    <>
      <Suspense>
        <MarketNote staff={staff}>{copy.everyMarket}</MarketNote>
      </Suspense>
      <Suspense fallback={<Loading>{copy.loading}</Loading>}>
        <List />
      </Suspense>
    </>
  );
}

async function List() {
  const read = await readClients(await serverClient(), await requestLogger());
  if (read.kind !== "ok")
    return <Failure kind={read.kind} words={copy.failures} retry="/clients" />;
  const today = dateIn("Africa/Cairo", new Date());
  const rows = read.data;
  return (
    <>
      <p className="text-admin-ink-muted text-dense">
        {rows.length > 0 ? `${summary(rows)}. ` : null}
        {copy.viewOnly}
      </p>
      <ClientsTable clients={rows.map((r) => toItem(r, today))} />
      {rows.some((r) => r.money_withheld) ? (
        <p className="text-admin-ink-muted text-dense">{copy.hiddenWhy}</p>
      ) : null}
    </>
  );
}
