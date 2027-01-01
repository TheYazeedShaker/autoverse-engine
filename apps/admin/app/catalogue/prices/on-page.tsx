import { Suspense, type ReactNode } from "react";
import { requestLogger, serverClient } from "../../../lib/auth/server";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../../lib/flags";
import { readCarPrices } from "../read";
import { Panel } from "../view-parts";
import { ArabicName } from "./arabic-name";
import { pricesCopy as copy } from "./copy";
import { PricesPanel } from "./prices-panel";
import { carPricesView } from "./view";

// A car's prices and its Arabic name, to change, behind admin_car_prices. Off, or a database that
// doesn't give the functions: the table to look at (`instead`), as before, and nothing more is read. They say every market, whichever is
// chosen in the top bar: that is what is being changed.

export async function CarPricesOnPage({ carId, instead }: { carId: string; instead: ReactNode }) {
  if (!(await isFlagEnabled(FLAGS.adminCarPrices, ADMIN_DISTINCT_ID))) return instead;
  return (
    <Suspense
      fallback={
        <Panel title={copy.title}>
          <p role="status" className="text-admin-ink-muted">
            {copy.loading}
          </p>
        </Panel>
      }
    >
      <Loaded carId={carId} instead={instead} />
    </Suspense>
  );
}

async function Loaded({ carId, instead }: { carId: string; instead: ReactNode }) {
  const read = await readCarPrices(await serverClient(), carId, await requestLogger());
  // Not there yet, or taken back (docs/runbooks/a12-car-prices-writes-undo.sql).
  if (read.kind === "missing" || read.kind === "refused") return instead;
  if (read.kind !== "ok")
    return (
      <Panel title={copy.title}>
        <p role="alert" className="text-admin-error">
          {copy.failed}
        </p>
      </Panel>
    );
  const view = carPricesView(read.data, new Date());
  return (
    <>
      <Panel title={copy.name.title} note={view.name.may ? copy.here : undefined}>
        <ArabicName carId={view.carId} name={view.name} />
      </Panel>
      <Panel title={copy.title} note={view.maySetPrices ? copy.here : undefined}>
        <PricesPanel view={view} />
      </Panel>
    </>
  );
}
