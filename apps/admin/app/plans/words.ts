import type { PlansDocument } from "../../lib/commercial/plans-read";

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
