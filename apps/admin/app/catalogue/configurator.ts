// Today's configurator server: where each of its cars lives, the code a client puts on a website, and
// its own admin, where cars are still added and changed. The server names a page from the brand's and
// the car's names there, not from their ids (makeBrandSlug and makeModelSlug in that server), so this
// does the same with the names public.admin_catalogue_links returns. They are not the Engine's names:
// one brand here can be two there, one for each market. Where the server is comes from a setting
// (ADMIN_CONFIGURATOR_URL); without it there is no link.
import type { CarLink } from "./read";

type Named = Pick<CarLink, "brand_name" | "model_name">;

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

function slugs({ brand_name: brand, model_name: name }: Named): [string, string] {
  const own = name.toLowerCase().startsWith(brand.toLowerCase())
    ? name.slice(brand.length).trimStart()
    : name;
  return [squeeze(brand), brand + squeeze(own).toLowerCase()];
}

export function configuratorUrl(car: Named, origin: string): string {
  const [brand, model] = slugs(car);
  return `${origin}/${encodeURIComponent(brand)}/${encodeURIComponent(model)}/`;
}

/** The car's whole name, as that server says it: the brand isn't repeated ("KX KX 5"). */
function fullName({ brand_name, model_name }: Named): string {
  const [brand, name] = [brand_name.trim(), model_name.trim()];
  const rest = name.slice(brand.length);
  const repeats =
    name.toLowerCase().startsWith(brand.toLowerCase()) && (rest === "" || /^[\s–—-]/.test(rest));
  return repeats ? name : `${brand} ${name}`;
}

const inAttribute = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * The code for a client's website, letter for letter what today's admin copies (embedSnippet on its
 * Clients page): the address isn't percent-encoded there, and a browser opens the same page either way.
 */
export function websiteCode(car: Named, origin: string): string {
  const url = inAttribute(`${origin}/${slugs(car).join("/")}/`);
  const title = fullName(car).replace(/"/g, "");
  return (
    `<iframe src="${url}"\n        title="${title.replace(/[<>]/g, "")} configurator"\n` +
    `        style="width:100%;aspect-ratio:16/9;border:0"\n        loading="lazy"\n        allow="fullscreen"></iframe>`
  );
}

/** Pages of today's admin. A brand's own page is where its cars are added and changed. */
export const currentAdmin = {
  cars: (origin: string, brandKey?: string) =>
    `${origin}/admin${brandKey ? `?brand=${encodeURIComponent(brandKey)}` : ""}`,
  protection: (origin: string) => `${origin}/admin/protection`,
  clients: (origin: string) => `${origin}/admin/clients`,
  client: (origin: string, brandKey: string) =>
    `${origin}/admin/clients/${encodeURIComponent(brandKey)}`,
};
