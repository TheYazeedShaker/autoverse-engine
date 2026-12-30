import { Suspense, type ReactNode } from "react";
import { count } from "../../lib/commercial/words";
import { Bar, FailedLine, Line, Panel } from "../analytics/parts";
import { LineList } from "../catalogue/view-parts";
import { clientsCopy as copy } from "./copy";
import { isOver, untilWords, type ClientLimit } from "./limits";
import { requestLimits, requestSupport } from "./limits-read";

// The two things about a client that come from reads of their own: what it uses against its plan, on
// Plan & Billing, and whether it lets our staff into its N-Gen, on AI Studio and above the list. Each
// loads by itself, so the client's record never waits for it, and isn't there while the database has no
// such read.

const { use, support } = copy;

const Block = ({ children }: { children: ReactNode }) => (
  <Suspense fallback={null}>{children}</Suspense>
);

const NAMES: Record<ClientLimit["feature_key"], string> = {
  "configurator.cars_max": use.cars,
  "studio.seats": use.seats,
};

export const PlanUse = ({ id }: { id: string }) => (
  <Block>
    <Use id={id} />
  </Block>
);

async function Use({ id }: { id: string }) {
  const read = await requestLimits();
  if (read.kind === "missing") return null;
  const mine = read.kind === "ok" ? read.data.filter((l) => l.org_id === id) : [];
  return (
    <Panel id="client-use" title={use.title} help={use.help}>
      {read.kind !== "ok" ? (
        <FailedLine>{use.failed}</FailedLine>
      ) : mine.length === 0 ? (
        <Line>{use.none}</Line>
      ) : (
        <ul className="grid gap-x-6 gap-y-4 px-4 py-4 sm:grid-cols-2">
          {mine.map((l) => (
            <li key={l.feature_key} className="flex flex-col gap-1.5">
              <span className="flex items-baseline justify-between gap-3">
                <span>{NAMES[l.feature_key]}</span>
                <span className="tabular-nums">
                  <b className="font-semibold">{count(l.used)}</b> of {count(l.allowed)}
                </span>
              </span>
              <Bar value={l.allowed > 0 ? (100 * l.used) / l.allowed : l.used > 0 ? 100 : 0} />
              {isOver(l) ? (
                <span className="text-admin-warning text-xs font-semibold">
                  {use.over(count(l.used - l.allowed))}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export const SupportAccess = ({ id }: { id: string }) => (
  <Block>
    <Access id={id} />
  </Block>
);

async function Access({ id }: { id: string }) {
  const read = await requestSupport();
  if (read.kind === "missing" || (read.kind === "ok" && read.data === null)) return null;
  const open = read.kind === "ok" ? read.data?.find((s) => s.org_id === id) : undefined;
  return (
    <Panel id="client-support" title={support.title} help={support.help}>
      {read.kind !== "ok" ? (
        <FailedLine>{support.failed}</FailedLine>
      ) : open ? (
        <p className="px-4 py-3">
          <b className="font-semibold">{support.open}</b> {untilWords(open.until)}.
        </p>
      ) : (
        <Line>{support.closed}</Line>
      )}
    </Panel>
  );
}

/** Above the list, and only while a client there has let us in. */
export const OpenToSupport = ({ clients }: { clients: { id: string; name: string }[] }) => (
  <Block>
    <OpenNow clients={clients} />
  </Block>
);

async function OpenNow({ clients }: { clients: { id: string; name: string }[] }) {
  const read = await requestSupport();
  if (read.kind === "missing") return null;
  if (read.kind !== "ok")
    return (
      <p role="status" className="text-admin-error text-dense">
        {support.failedAll}
      </p>
    );
  const lines = (read.data ?? []).flatMap((s) => {
    const client = clients.find((c) => c.id === s.org_id);
    return client
      ? [
          {
            key: s.org_id,
            label: client.name,
            note: untilWords(s.until),
            href: `/clients?client=${s.org_id}&tab=studio`,
          },
        ]
      : [];
  });
  return lines.length > 0 ? <LineList title={support.now} lines={lines} /> : null;
}
