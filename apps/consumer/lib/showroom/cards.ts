import type { VehicleCardProps } from "@autoverse/ui";
import type { Copy, Lang } from "./copy";
import {
  formatPrice,
  type Price,
  type Showroom,
  type ShowroomModel,
  type ShowroomTrim,
} from "./loader";

// Loader view → ModelSection / VehicleCard props (spec §5.6, §5.7). Pure, so every rule is unit
// tested. All copy comes from the i18n layer and all numbers are formatted for the page's language.
// The image element itself is built by the page (next/image).

export type CardProps = Omit<VehicleCardProps, "image">;

export interface SectionProps {
  id: string;
  name: string;
  descriptor: string;
  price: string;
}

/** Numbers in the page's language: Arabic-Indic digits for AR (market locale), Western for EN. */
function numberFormat(lang: Lang, market: Showroom["market"], fractionDigits = 0) {
  return new Intl.NumberFormat(lang === "ar" ? market.locale : `en-${market.code}`, {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  });
}

export function sectionProps(
  model: ShowroomModel,
  lang: Lang,
  market: Showroom["market"],
  t: Copy,
): SectionProps {
  // "SUV · Electric · AWD": body, fuel and the (first trim's) drive, from the vocabulary.
  const drive = model.trims[0]?.stats.drive ?? null;
  const descriptor = [model.body, model.fuel, drive]
    .filter((v): v is NonNullable<typeof v> => v !== null)
    .map((v) => v.label[lang])
    // A car not on sale yet: its figures are the expected ones, and the page says so.
    .concat(model.comingSoon ? t.expectedSpec : [])
    .join(" · ");
  return {
    id: model.slug,
    name: model.name[lang],
    descriptor,
    price: priceLine(model, model.fromPrice, lang, market, t),
  };
}

/** What a car without a price says: on request, or, before it is on sale, to be announced. */
const noPrice = (model: ShowroomModel, t: Copy) =>
  model.comingSoon ? t.priceToBeAnnounced : t.priceOnRequest;

/** The price in one line: "From EGP 3,900,000", after "Coming soon · " for a car not on sale yet. */
export function priceLine(
  model: ShowroomModel,
  price: Price,
  lang: Lang,
  market: Showroom["market"],
  t: Copy,
): string {
  const line =
    price.kind === "amount"
      ? `${t.from} ${formatPrice(price, lang, market, t.priceOnRequest)}`
      : noPrice(model, t);
  return model.comingSoon ? `${t.comingSoon} · ${line}` : line;
}

export function cardProps(
  model: ShowroomModel,
  trim: ShowroomTrim,
  lang: Lang,
  market: Showroom["market"],
  t: Copy,
): CardProps {
  // A model with one trim shows just its name; with several, each card names its trim.
  const title =
    model.trims.length > 1 ? `${model.name[lang]} ${trim.name[lang]}` : model.name[lang];
  const int = numberFormat(lang, market);
  const oneDecimal = numberFormat(lang, market, 1);
  // Slice 8: the card's figures count up once seen. The tween formats like the server did: same
  // locale, and the numbering system resolved here, so its digits match the final text.
  const count = (to: number, f: Intl.NumberFormat) => {
    const o = f.resolvedOptions();
    return {
      to,
      fractionDigits: o.maximumFractionDigits ?? 0,
      locale: o.locale,
      numberingSystem: o.numberingSystem,
    };
  };

  const attributes: CardProps["attributes"] = [];
  if (model.fuel) attributes.push({ icon: "fuel", label: model.fuel.label[lang] });
  if (trim.stats.drive) attributes.push({ icon: "drive", label: trim.stats.drive.label[lang] });
  if (model.transmission) {
    attributes.push({ icon: "transmission", label: model.transmission.label[lang] });
  }

  const stats: CardProps["stats"] = [];
  const { accelS, powerHp, topSpeedKph, seats } = trim.stats;
  if (accelS !== null) {
    stats.push({
      icon: "accel",
      value: oneDecimal.format(accelS),
      unit: t.unitSeconds,
      label: t.accel,
      count: count(accelS, oneDecimal),
    });
  }
  if (powerHp !== null) {
    stats.push({
      icon: "power",
      value: int.format(powerHp),
      unit: t.unitHp,
      label: t.power,
      count: count(powerHp, int),
    });
  }
  if (topSpeedKph !== null) {
    stats.push({
      icon: "top-speed",
      value: int.format(topSpeedKph),
      unit: t.unitKph,
      label: t.topSpeed,
      count: count(topSpeedKph, int),
    });
  }

  const details: CardProps["details"] = [];
  if (model.efficiency) {
    details.push({
      icon: model.efficiency.icon,
      label: model.efficiency.label[lang],
      value: model.efficiency.value,
    });
  }
  if (seats !== null) {
    details.push({
      icon: "seats",
      label: t.seatingCapacity,
      value: t.seats(int.format(seats), seats),
    });
  }

  return {
    id: `${model.slug}-${trim.slug}`,
    // The accent line above the name: the year, or that the car isn't on sale yet.
    year: model.comingSoon ? t.comingSoon : model.year === null ? null : String(model.year),
    badge: model.badge,
    title,
    attributes,
    imagePlaceholderLabel: t.imageComingSoon,
    highlightsLabel: t.highlights,
    stats,
    details,
    // The configurator and trim pages have their own specs and don't exist yet, so these are
    // honestly disabled rather than linking to a 404 (spec §9: later slices / pages).
    // A car not on sale yet has nothing to configure: that place is "Register your interest", which
    // the page fills with a working button while lead capture is on.
    configure: { label: model.comingSoon ? t.registerInterest : t.configure },
    explore: { label: t.explore },
    price:
      trim.price.kind === "amount"
        ? { label: t.from, value: formatPrice(trim.price, lang, market, t.priceOnRequest) }
        : { label: "", value: noPrice(model, t) },
  };
}
