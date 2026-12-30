"use server";

import { redirect } from "next/navigation";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { evaluateStaff } from "../../lib/auth/staff";
import { requestCars } from "../../lib/cars/car-map";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../lib/flags";
import { shellCopy } from "../../lib/copy";
import type { Place } from "../../lib/shell/search";
import { carsHref } from "../catalogue/query";

// The brands and cars the top bar's search can jump to, read when somebody opens it and not before. A
// server action is a POST anyone can send, so it runs the full guard itself; the reads are the person's
// own, so a role that can't open the Catalogue gets none. What is typed never leaves the browser.
// null: they couldn't be read.
export async function readPlaces(): Promise<Place[] | null> {
  const log = await requestLogger();
  if (!(await isFlagEnabled(FLAGS.adminTopBar, ADMIN_DISTINCT_ID))) return [];
  const guard = await evaluateStaff(await serverClient(), null, "r", log);
  switch (guard.kind) {
    case "allow":
      break;
    case "signed_out":
      return redirect("/sign-in");
    case "needs_totp":
      return redirect("/sign-in/verify");
    case "not_staff":
    case "inactive":
      return redirect(`/auth/end?reason=${guard.kind}`);
    case "no_access":
    case "error":
      return null;
  }
  const { map, linked } = await requestCars(guard.staff);
  if (map.state === "failed") return null;
  if (map.state !== "ok" || !linked) return [];
  const copy = shellCopy.search;
  const brands = new Map<string, { name: string; cars: number }>();
  for (const { brand } of map.cars) {
    const cars = brands.get(brand.slug)?.cars ?? 0;
    brands.set(brand.slug, { name: brand.name, cars: cars + 1 });
  }
  return [
    ...[...brands].map(([slug, { name, cars }]) => ({
      key: `brand ${slug}`,
      label: name,
      note: copy.brand(cars),
      href: carsHref({ brand: slug }),
    })),
    ...map.cars.map((c) => ({
      key: `car ${c.id}`,
      label: c.name.toLowerCase().startsWith(c.brand.name.toLowerCase())
        ? c.name
        : `${c.brand.name} ${c.name}`,
      note: copy.car,
      href: carsHref({ car: c.id }),
    })),
  ];
}
