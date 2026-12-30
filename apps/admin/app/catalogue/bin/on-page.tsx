import { Button } from "@autoverse/ui";
import { AreaSkeleton } from "../../../components/shell/area-skeleton";
import type { StaffMember } from "../../../lib/auth/decide";
import { requestLogger, serverClient } from "../../../lib/auth/server";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../../lib/flags";
import { mayRead } from "../../../lib/overview/read";
import { shellAreas } from "../../../lib/shell/context";
import { Suspense } from "react";
import { carsHref } from "../query";
import { readCarMarkets, type CarAnswer } from "../read";
import { Panel } from "../view-parts";
import { BinList } from "./bin-list";
import type { BinRow } from "./contract";
import { binCopy as copy } from "./copy";
import { DeleteButton } from "./delete-button";
import { readBin } from "./read";
import { binLines } from "./view";

// Deleting from the Catalogue, and what was deleted, behind admin_recycle_bin. Off: none of it is there and
// nothing is read. Who sees what is the database's own rule: cars go by the Catalogue's area, brands by the
// Clients area. So a person sees the deleted cars, the deleted brands, or both.

export const binIsOn = () => isFlagEnabled(FLAGS.adminRecycleBin, ADMIN_DISTINCT_ID);

const may = async (staff: StaffMember, area: "catalogue" | "clients") =>
  (await mayRead(await serverClient(), staff, area, await requestLogger(), "w")) === true;

/** Last on a car's page, for who may change the Catalogue. */
export async function DeleteCar({ staff, car }: { staff: StaffMember; car: CarAnswer }) {
  if (!(await binIsOn()) || !(await may(staff, "catalogue"))) return null;
  const note = copy.car.note(car.name_en);
  return (
    <Panel title={copy.title}>
      {car.publish_state === "published" ? (
        <p className="text-admin-ink-muted">{copy.car.published}</p>
      ) : (
        <>
          <p className="text-admin-ink-muted">{note}</p>
          <DeleteButton
            of={{ entity: "model", id: car.id }}
            label={copy.car.button(car.name_en)}
            ask={copy.car.ask(car.name_en)}
            consequence={`${note} ${copy.kept}`}
          />
        </>
      )}
    </Panel>
  );
}

/** Last on a brand's page, for who may change clients. `carId`: any of its cars, which says its id. */
export async function DeleteBrand({
  staff,
  carId,
  brand,
}: {
  staff: StaffMember;
  carId: string;
  brand: string;
}) {
  if (!(await binIsOn()) || !(await may(staff, "clients"))) return null;
  const read = await readCarMarkets(await serverClient(), carId, await requestLogger());
  if (read.kind !== "ok") return null;
  const note = copy.brand.note(brand);
  return (
    <Panel title={copy.title}>
      <p className="text-admin-ink-muted">{note}</p>
      <DeleteButton
        of={{ entity: "brand", id: read.data.brand_id }}
        label={copy.brand.button(brand)}
        ask={copy.brand.ask(brand)}
        consequence={`${note} ${copy.kept}`}
      />
    </Panel>
  );
}

/** The Catalogue's fourth view: every market's, whichever is chosen in the top bar. */
export const Deleted = ({ staff }: { staff: StaffMember }) => (
  <Suspense
    fallback={
      <AreaSkeleton area="catalogue" label={copy.list.loading} parts={["line", "panels"]} />
    }
  >
    <Loaded staff={staff} />
  </Suspense>
);

async function Loaded({ staff }: { staff: StaffMember }) {
  const [supabase, log] = [await serverClient(), await requestLogger()];
  // The page's own guard has asked for the Catalogue; the brands are asked for only when they may be read.
  const seesBrands = (await shellAreas(staff)).areas.includes("clients");
  const [cars, brands, changesCars, changesBrands] = await Promise.all([
    readBin(supabase, "model", log),
    seesBrands ? readBin(supabase, "brand", log) : null,
    may(staff, "catalogue"),
    may(staff, "clients"),
  ]);
  return (
    <>
      <p className="text-admin-ink-muted text-dense">{copy.list.note}</p>
      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
        <Part title={copy.list.cars} rows={cars}>
          {(rows) => (
            <BinList
              lines={binLines("model", rows, brands ?? [])}
              empty={copy.list.noCars}
              canRestore={changesCars}
            />
          )}
        </Part>
        {seesBrands ? (
          <Part title={copy.list.brands} rows={brands}>
            {(rows) => (
              <BinList
                lines={binLines("brand", rows)}
                empty={copy.list.noBrands}
                canRestore={changesBrands}
              />
            )}
          </Part>
        ) : null}
      </div>
    </>
  );
}

const Part = ({
  title,
  rows,
  children,
}: {
  title: string;
  rows: BinRow[] | null;
  children: (rows: BinRow[]) => React.ReactNode;
}) => (
  <Panel title={title}>
    {rows ? (
      children(rows)
    ) : (
      <div role="alert" className="flex flex-wrap items-center gap-3">
        <p className="text-admin-error me-auto">{copy.list.failed}</p>
        <Button asChild variant="secondary" className="min-h-11">
          {/* A plain link: a full load, so the reads run again. */}
          <a href={carsHref({ view: "deleted" })}>{copy.list.retry}</a>
        </Button>
      </div>
    )}
  </Panel>
);
