import type { CarSide, Directory, Scope } from "../../../lib/cars/directory";
import type { Kind } from "./figures";

// Which car or brand of the Catalogue a brochure's or the showroom's page is about, worked out from its
// address: the showcase writes its own short names there, so letters and digits are all that is compared,
// and a name that fits two cars fits none. Pure.

const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

export interface PageCar {
  /** Whether the page is in what was chosen; null when its address doesn't say whose page it is. */
  inScope: boolean | null;
  /** The Catalogue's pages for the page's own car and its brand. */
  carHref: string | null;
  brandHref: string | null;
}

export function pageCars(sides: readonly CarSide[], scope: Scope, directory: Directory) {
  // A page's visits are the page's own, whichever markets the car's configurator serves.
  const sold = (b: string, m: string) => scope.has(b, m) || scope.shared(b, m);
  const brandOf = (s: CarSide) => directory.brandParam(s.brandKey);
  const only = <T>(values: readonly T[]) => {
    const all = new Set(values);
    return all.size === 1 ? [...all][0] : undefined;
  };
  return (kind: Kind, path: string): PageCar => {
    const [, brandSlug, brandCar] = /^\/brands\/([^/]+)(?:\/([^/]+))?$/.exec(path) ?? [];
    const slug = brandCar ?? /^\/brochure(?:-v3)?\/([^/]+)$/.exec(path)?.[1];
    const named = (s: CarSide, text: string, names: (string | undefined)[]) =>
      names.some((n) => n && plain(n) === plain(text));
    const brand =
      brandSlug &&
      only(
        sides
          .filter((s) =>
            named(s, brandSlug, [s.brand?.slug, s.brand?.name, s.brandKey, s.brandName]),
          )
          .map(brandOf),
      );
    const ofBrand = brandSlug ? sides.filter((s) => brandOf(s) === brand) : sides;
    const id =
      slug &&
      only(ofBrand.filter((s) => named(s, slug, [s.modelKey, s.modelName])).map((s) => s.id));
    const mine = id ? sides.filter((s) => s.id === id) : !slug && brand ? ofBrand : [];
    const first = mine[0] ?? ofBrand[0];
    return {
      inScope: mine.length > 0 ? mine.some((s) => sold(s.brandKey, s.modelKey)) : null,
      carHref: id && first ? directory.carHref(first.brandKey, first.modelKey) : null,
      brandHref: brand && first ? directory.brandHref(first.brandKey) : null,
    };
  };
}
