"use client";

import { carsHref } from "../../app/catalogue/query";
import { NameLink } from "../../components/name-link";

/** A car's name, and under it whose it is and where. Links only when the Catalogue can be opened. */
export function CarName({
  id,
  name,
  under,
  linked,
}: {
  id: string;
  name: string;
  under: string;
  linked: boolean;
}) {
  return (
    <span className="flex min-w-0 flex-col items-start">
      <NameLink name={name} href={linked ? carsHref({ car: id }) : null} />
      <span className="text-admin-ink-muted text-xs font-normal">{under}</span>
    </span>
  );
}

export function BrandName({ slug, name, linked }: { slug: string; name: string; linked: boolean }) {
  return <NameLink name={name} href={linked ? carsHref({ brand: slug }) : null} />;
}
