import { nameOf } from "../../../app/analytics/words";
import type { Catalogue } from "../../../app/catalogue/load";
import type { Read } from "../../../app/catalogue/read";
import { brandsOf, inMarket } from "../../../app/clients/brands";
import type { ClientRow } from "../../../app/clients/read";
import { requestClients } from "../../../app/clients/request";
import type { StaffMember } from "../../../lib/auth/decide";
import { requestCars } from "../../../lib/cars/car-map";
import type { CarSide } from "../../../lib/cars/directory";
import { marketName } from "../../../lib/shell/markets";

/** A car by the Analytics page's own value: the Catalogue's names, else the configurator's, else its ids. */
export function carName(
  car: string,
  { brandKey, modelKey }: { brandKey: string; modelKey: string },
  { sides }: { sides: readonly CarSide[] },
  catalogue: Read<Catalogue> | null,
) {
  const listed = catalogue?.kind === "ok" ? catalogue.data.cars.find((c) => c.id === car) : null;
  const mine = sides.filter((s) => s.id === car);
  const [side] = mine;
  return {
    listed: listed ?? null,
    name: listed?.name ?? side?.modelName ?? nameOf(modelKey, "model"),
    brand: listed?.brandName ?? side?.brand?.name ?? side?.brandName ?? nameOf(brandKey, "brand"),
    markets: [...new Set(mine.flatMap((s) => s.markets))].sort().map(marketName).join(" · "),
  };
}

/** The clients of the market in the top bar, as the Clients page lists them; null: they couldn't be read. */
export async function clientsHere(staff: StaffMember): Promise<ClientRow[] | null> {
  const [read, { map, market, linked }] = await Promise.all([requestClients(), requestCars(staff)]);
  return read.kind === "ok"
    ? read.data.filter(
        (c) => c.kind === "client" && inMarket(brandsOf(c.brand_ids, map, linked), market),
      )
    : null;
}
