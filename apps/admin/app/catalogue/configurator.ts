// The live configurator's address for a car. The server names its pages from the brand's and the car's
// names, not their ids (makeBrandSlug and makeModelSlug in the configurator server), so this does the
// same. Where the configurator lives is a setting (ADMIN_CONFIGURATOR_URL); without it, or for a car the
// configurator doesn't have, there is no link.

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
  car: { brand_name: string; name_en: string; in_configurator: boolean },
  origin: string | null,
): string | null {
  if (!origin || !car.in_configurator) return null;
  const { brand_name: brand, name_en: name } = car;
  const own = name.toLowerCase().startsWith(brand.toLowerCase())
    ? name.slice(brand.length).trimStart()
    : name;
  const model = brand + squeeze(own).toLowerCase();
  return `${origin}/${encodeURIComponent(squeeze(brand))}/${encodeURIComponent(model)}/`;
}
