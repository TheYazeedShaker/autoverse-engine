import { pickTab } from "@autoverse/ui";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { AlertBell } from "../../../components/shell/alert-bell";
import { ArrivesIn } from "../../../components/shell/arrives-in";
import { requireStaff } from "../../../lib/auth/guard";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../../lib/flags";
import { TRACE_HEADER } from "../../../lib/log";
import { STAFF_ROUTES } from "../../../lib/routes";
import { Client, CLIENT_TABS } from "../../clients/client";
import { Clients } from "../../clients/clients";
import { parseShow } from "../../clients/words";

export const metadata: Metadata = { title: "Clients" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Clients (A16, view only), behind its own flag: off, the shell with its one line, and nothing is read.
// `?show=<filter>` lists some of them; `?client=<id>` opens one; anything that isn't an id opens the list.
export default async function ClientsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const staff = await requireStaff(STAFF_ROUTES.clients);
  const enabled = await isFlagEnabled(
    FLAGS.adminClients,
    ADMIN_DISTINCT_ID,
    (await headers()).get(TRACE_HEADER) ?? undefined,
  );
  const { client, tab, show } = await searchParams;
  return (
    <>
      <AlertBell staff={staff} />
      {!enabled ? (
        <ArrivesIn area="clients" />
      ) : typeof client === "string" && UUID.test(client) ? (
        <Client id={client} tab={pickTab(tab, CLIENT_TABS)} staff={staff} />
      ) : (
        <Clients staff={staff} show={parseShow(show)} />
      )}
    </>
  );
}
