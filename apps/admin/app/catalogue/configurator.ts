// The live configurator's address for each of its cars. The server names its pages from the brand's and
// the car's names there, not from their ids (makeBrandSlug and makeModelSlug in the configurator
// server), so this does the same with the names public.admin_catalogue_links returns. They are not the
// Engine's names: one brand here can be two there, one for each market. Where the configurator lives is
// a setting (ADMIN_CONFIGURATOR_URL); without it there is no link.
import type { CarLink } from "./read";

/** The setting as an https origin, or null. */
export function configuratorOrigin(value = process.env.ADMIN_CONFIGURATOR_URL): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.origin : null;
  } catch {
    return null;
  }
}

const squeeze = (text: string) => text.replace(/\s+/g, "");

export function configuratorUrl(
  { brand_name: brand, model_name: name }: Pick<CarLink, "brand_name" | "model_name">,
  origin: string,
): string {
  const own = name.toLowerCase().startsWith(brand.toLowerCase())
    ? name.slice(brand.length).trimStart()
    : name;
  const model = brand + squeeze(own).toLowerCase();
  return `${origin}/${encodeURIComponent(squeeze(brand))}/${encodeURIComponent(model)}/`;
}

/** One link of a car: the market it is for is named only when the car has more than one. */
export interface ConfiguratorLink {
  href: string;
  market: string | null;
}

/** Each car's links, by its id, the main side first. */
export function configuratorLinks(
  links: readonly CarLink[],
  origin: string | null,
): Map<string, ConfiguratorLink[]> {
  const byCar = new Map<string, CarLink[]>();
  if (origin) for (const l of links) byCar.set(l.model_id, [...(byCar.get(l.model_id) ?? []), l]);
  return new Map(
    [...byCar].map(([id, sides]) => [
      id,
      sides.map((side) => ({
        href: configuratorUrl(side, origin ?? ""),
        market: sides.length > 1 ? (side.market_code ?? side.brand_name) : null,
      })),
    ]),
  );
}
