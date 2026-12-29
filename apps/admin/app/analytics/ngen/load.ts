import type { StaffMember } from "../../../lib/auth/decide";
import { requestCars } from "../../../lib/cars/car-map";
import { dateIn } from "../../../lib/overview/figures";
import { openAreas } from "../../../lib/shell/open-areas";
import { requestClients } from "../../clients/request";
import { placesOf } from "./places";
import { requestNgen } from "./request";
import { viewOf, type NgenView } from "./view";

export async function ngenView(
  staff: StaffMember,
  days: number,
  client: string | null,
): Promise<NgenView | "missing" | null> {
  const [answer, { map, market, linked }, open] = await Promise.all([
    requestNgen(days, null),
    requestCars(staff),
    openAreas(staff),
  ]);
  if (!answer || answer === "missing") return answer;
  const clients = open.has("clients") ? await requestClients() : null;
  const brands = new Map(
    clients?.kind === "ok" ? clients.data.map((c) => [c.org_id, c.brand_ids] as const) : [],
  );
  return viewOf(answer, {
    client,
    places: placesOf(map, linked, brands),
    market: map.state === "ok" ? market : null,
    chosenMarket: market,
    carMap: map.state,
    open,
    today: dateIn("Africa/Cairo", new Date()),
  });
}
