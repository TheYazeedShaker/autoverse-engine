import type { BrandMarketKeeper, CarMarketKeeper } from "../read";
import type { Language } from "./countries";

export const marketsCopy = {
  title: "Markets",
  /** The page around it says it is for viewing only. */
  here: "Changed here, not in the current admin",
  failed: "The markets couldn't be loaded. Refresh to try again.",
  loading: "Loading the markets…",
  viewOnly: "Only an owner, operations, tech or an artist can change these.",
  market: "Market",
  choose: "Choose a market",
  configurator: "Configurator",
  add: "Add a market",
  change: "Change",
  remove: "Remove",
  changeOf: (market: string) => `Change the configurator in ${market}`,
  removeOf: (market: string) => `Remove ${market}`,
  marketRequired: "Choose a market first.",
  none: "No configurator",
  noneYet: "No configurator yet",
  unset: "Configurator with no market set",
  own: (market: string) => `${market} configurator`,
  itsOwn: "Its own configurator",
  sameAs: (markets: string) => `The same configurator as ${markets}`,
  car: {
    empty: "This car is in no market yet.",
    addTitle: (car: string) => `Add a market to ${car}`,
    addNote:
      "The car then shows there, with its price and brochure still to be added. Visitors see no change.",
    everywhere: "The car is in every market of its brand. Add a market to the brand first.",
    brand: "Open the brand",
    shared:
      "One configurator for several markets: a visit doesn't say which market it came from, so its visits can't be split.",
    fixed: "The current admin has a configurator for this market, so that one serves the car here.",
    changeTitle: (car: string, market: string) => `${car} in ${market}`,
    changeNote: "Which configurator serves the car in this market. Visitors see no change.",
    save: "Save",
    removeTitle: (car: string, market: string) => `Remove ${car} from ${market}?`,
    removeNote: (market: string) =>
      `The car won't show in ${market} in this admin any more. Its configurator stays, and visitors see no change.`,
    removeUnsure:
      " The brochure site couldn't be asked whether the car has a brochure there, so check that first.",
    removeLabel: "Remove it",
    added: (market: string) => `Added ${market}.`,
    changed: (market: string) => `Changed the configurator in ${market}.`,
    removed: (market: string) => `Removed ${market}.`,
    keeps: {
      own_market: "It is the configurator's own market in the current admin, and is changed there.",
      prices: "It has prices there. Remove them first.",
      brochure: "It has a published brochure there. Take it down first.",
    } satisfies Record<CarMarketKeeper, string>,
  },
  brand: {
    empty: "This brand is in no market yet.",
    addTitle: (brand: string) => `Add a market to ${brand}`,
    addNote: "Its cars can then be added to it, one by one. Nothing goes live.",
    language: "Language",
    languages: { en: "English", ar: "Arabic" } satisfies Record<Language, string>,
    money: (currency: string) => `Prices there are in ${currency}. This can't be changed later.`,
    everywhere: "The brand is in every market on the list.",
    removeTitle: (brand: string, market: string) => `Remove ${market} from ${brand}?`,
    removeNote: (market: string) =>
      `The brand won't be in ${market} any more. No car is sold there and nothing else belongs to it.`,
    keepsTitle: "It stays while something belongs to it:",
    keeps: {
      cars: "cars sold there",
      live: "it is live",
      prices: "prices",
      stock: "cars in stock",
      brochures: "published brochures",
      leads: "leads",
      consent: "consent texts",
      settings: "its look or where its leads go",
    } satisfies Record<BrandMarketKeeper, string>,
  },
} as const;

export const marketsFailure = {
  pageOff: "Changing markets is switched off. Nothing was changed.",
  notAllowed: "Your role can't change the Catalogue. Nothing was changed.",
  guardFailed: "Your access couldn't be checked. Nothing was changed. Try again.",
  invalid: "That request isn't valid. Nothing was changed.",
  notReady: "This isn't switched on yet. Nothing was changed.",
  signInAgain: "Your sign-in has expired. Nothing was changed. Sign in again.",
  unconfirmed:
    "We couldn't confirm whether this was saved. Close this and look at the list before trying again.",
  onSite: "The car has a brochure on the brochure site in this market. Take it down first.",
  siteUnknown:
    "The brochure site couldn't be asked whether the car has a brochure there. Nothing was changed. Try again.",
} as const;
