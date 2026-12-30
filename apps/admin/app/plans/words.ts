import type { NamedClient } from "../../components/client-links";
import type { PlansDocument } from "../../lib/commercial/plans-read";
import { STATUS } from "../clients/copy";
import type { ClientRow } from "../clients/read";

export interface FeatureGroup {
  key: string;
  name: string;
  features: PlansDocument["features"];
}

/** The features under their product, both in the database's order; a product it doesn't name keeps its key. */
export function featureGroups({ products, features }: PlansDocument): FeatureGroup[] {
  const keys = [...new Set([...products.map((p) => p.key), ...features.map((f) => f.product_key)])];
  return keys.flatMap((key) => {
    const mine = features.filter((f) => f.product_key === key);
    const name = products.find((p) => p.key === key)?.name ?? key;
    return mine.length > 0 ? [{ key, name, features: mine }] : [];
  });
}

/** Who has an unfinished contract on a plan: what the plan's own number counts. */
export function onPlan(id: string, rows: readonly ClientRow[]): NamedClient[] {
  return rows.flatMap((r) => {
    const s = r.subscription_status;
    if (r.plan_id !== id || !s || s === "ended" || s === "cancelled") return [];
    return [{ id: r.org_id, name: r.name, note: s === "active" ? null : STATUS[s].label }];
  });
}
