import { Suspense } from "react";
import { MarketNote } from "../../components/market-note";
import { Failure, Loading } from "../../components/read-failure";
import type { StaffMember } from "../../lib/auth/decide";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { Panel } from "../analytics/parts";
import { pricesCopy as copy } from "./copy";
import { readPriceBook } from "./read";
import { priceGroups, type PriceItem, type PriceValue } from "./words";

// The price book (A20, view only), built from the system's own pieces: no approved design exists (D10).
// One panel per group. Only the money roles read this area; our own and the bank details come from the
// database for owner and finance alone.

export function PriceBook({ staff }: { staff: StaffMember }) {
  return (
    <>
      <Suspense>
        <MarketNote staff={staff}>{copy.everyMarket}</MarketNote>
      </Suspense>
      <Suspense fallback={<Loading>{copy.loading}</Loading>}>
        <Book />
      </Suspense>
    </>
  );
}

async function Book() {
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
                <Item key={item.key} item={item} />
              ))}
            </dl>
          </Panel>
        ))}
      </div>
    </>
  );
}

function Item({ item: { label, value } }: { item: PriceItem }) {
  const short = value.kind === "figure";
  return (
    <div
      className={`border-admin-line border-b px-4 py-2 last:border-b-0 ${short ? "flex items-baseline justify-between gap-3" : ""}`}
    >
      <dt className={`min-w-0 break-words ${short ? "" : "font-semibold"}`}>{label}</dt>
      <dd className={short ? "shrink-0 text-end font-semibold tabular-nums" : "min-w-0 pt-1"}>
        <Value value={value} />
      </dd>
    </div>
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
