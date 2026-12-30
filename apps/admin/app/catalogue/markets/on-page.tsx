import { Suspense } from "react";
import type { StaffMember } from "../../../lib/auth/decide";
import { requestLogger, serverClient } from "../../../lib/auth/server";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../../lib/flags";
import { mayRead } from "../../../lib/overview/read";
import { marketName } from "../../../lib/shell/markets";
import { carsHref } from "../query";
import { readBrandMarkets, readCarMarkets, type CarAnswer } from "../read";
import { Panel } from "../view-parts";
import { BrandMarketsPanel } from "./brand-markets";
import { CarMarketsPanel } from "./car-markets";
import { marketsCopy as copy } from "./copy";
import { COUNTRIES } from "./countries";
import { brochuresOnSite } from "./on-site";
import { carMarketsView } from "./view";

// The markets on a car's and on a brand's page, behind admin_car_markets. Off: nothing is there and nothing
// is read. They load by themselves, so the page doesn't wait for the brochure site. They say every market,
// whichever is chosen in the top bar: that is what is being changed.

const on = () => isFlagEnabled(FLAGS.adminCarMarkets, ADMIN_DISTINCT_ID);

const Waiting = () => (
  <Panel title={copy.title}>
    <p role="status" className="text-admin-ink-muted">
      {copy.loading}
    </p>
  </Panel>
);
const Failed = () => (
  <Panel title={copy.title}>
    <p role="alert" className="text-admin-error">
      {copy.failed}
    </p>
  </Panel>
);

type Car = Pick<CarAnswer, "id" | "name_en" | "brand_slug" | "brand_name">;

export async function CarMarketsOnPage({ staff, car }: { staff: StaffMember; car: Car }) {
  if (!(await on())) return null;
  return (
    <Suspense fallback={<Waiting />}>
      <OfCar staff={staff} car={car} />
    </Suspense>
  );
}

async function OfCar({ staff, car }: { staff: StaffMember; car: Car }) {
  const [supabase, log] = [await serverClient(), await requestLogger()];
  const [read, site, editor] = await Promise.all([
    readCarMarkets(supabase, car.id, log),
    brochuresOnSite(supabase, car, log),
    mayRead(supabase, staff, "catalogue", log, "catalogue", "w"),
  ]);
  // A database without the functions yet is a page without this.
  if (read.kind === "missing") return null;
  if (read.kind !== "ok") return <Failed />;
  return (
    <Panel title={copy.title} note={editor === true ? copy.here : undefined}>
      <CarMarketsPanel
        car={car.name_en}
        brandHref={carsHref({ brand: car.brand_slug })}
        view={carMarketsView(read.data, site)}
        canEdit={editor === true}
      />
    </Panel>
  );
}

/** `carId`: any car of the brand. The Catalogue's reads know a brand by its address, not by its id. */
export async function BrandMarketsOnPage(props: {
  staff: StaffMember;
  carId: string;
  brand: string;
}) {
  if (!(await on())) return null;
  return (
    <Suspense fallback={<Waiting />}>
      <OfBrand {...props} />
    </Suspense>
  );
}

async function OfBrand({
  staff,
  carId,
  brand,
}: {
  staff: StaffMember;
  carId: string;
  brand: string;
}) {
  const [supabase, log] = [await serverClient(), await requestLogger()];
  const [car, editor] = await Promise.all([
    readCarMarkets(supabase, carId, log),
    mayRead(supabase, staff, "catalogue", log, "catalogue", "w"),
  ]);
  if (car.kind === "missing") return null;
  const read = car.kind === "ok" ? await readBrandMarkets(supabase, car.data.brand_id, log) : car;
  if (read.kind !== "ok") return <Failed />;
  const languages = new Intl.DisplayNames(["en"], { type: "language" });
  return (
    <Panel title={copy.title} note={editor === true ? copy.here : undefined}>
      <BrandMarketsPanel
        brand={brand}
        brandId={read.data.brand_id}
        canEdit={editor === true}
        names={Object.fromEntries(Object.keys(COUNTRIES).map((code) => [code, marketName(code)]))}
        lines={read.data.markets.map((m) => ({
          market: m.market_code,
          name: marketName(m.market_code),
          currency: m.currency,
          language: languages.of(m.locale.split("-")[0] ?? m.locale) ?? m.locale,
          updatedAt: m.updated_at,
          keeps: m.kept_by,
        }))}
      />
    </Panel>
  );
}
