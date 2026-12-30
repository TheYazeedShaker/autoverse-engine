/** The words of deleting a car or a brand, and of what was deleted. */
export const binCopy = {
  title: "Delete",
  car: {
    button: (car: string) => `Delete ${car}`,
    note: (car: string) =>
      `${car} leaves this admin's lists: the Catalogue, its links, Brochures. Its configurator and any brochure stay online, and the current admin keeps it.`,
    published:
      "This car is published, so it can't be deleted. It has to be unpublished first, which isn't in this admin yet.",
    ask: (car: string) => `Delete ${car}?`,
  },
  brand: {
    button: (brand: string) => `Delete ${brand}`,
    note: (brand: string) =>
      `${brand} and all its cars, in every market, leave this admin's lists. Their configurators and brochures stay online, and the current admin keeps them.`,
    ask: (brand: string) => `Delete ${brand}?`,
  },
  kept: "You can bring it back from Recently deleted for at least 30 days.",
  confirm: "Delete it",
  list: {
    note: "What was deleted from this admin. What the current admin deleted is in its own list, there.",
    cars: "Cars",
    brands: "Brands",
    noCars: "No car was deleted.",
    noBrands: "No brand was deleted.",
    failed: "These couldn't be loaded.",
    retry: "Try again",
    loading: "Loading what was deleted…",
    deleted: (when: string) => `Deleted ${when}`,
    until: (day: string) => `Kept at least until ${day}`,
    archived: "Kept for good: it has leads or invoices",
    brandToo: (brand: string) => `Its brand, ${brand}, is deleted too. Restore the brand first.`,
    restore: "Restore",
    restoreOf: (name: string) => `Restore ${name}`,
    restoreAsk: (name: string) => `Restore ${name}?`,
    restoreCar: "It is in this admin's lists again, as it was.",
    restoreBrand:
      "It is in this admin's lists again, with the cars that weren't deleted by themselves.",
    restored: (name: string) => `Restored ${name}.`,
  },
} as const;

export const binFailure = {
  pageOff: "Deleting and restoring is switched off. Nothing was changed.",
  notAllowed: "Your role can't change this. Nothing was changed.",
  guardFailed: "Your access couldn't be checked. Nothing was changed. Try again.",
  invalid: "That request isn't valid. Nothing was changed.",
  notReady: "This isn't switched on yet. Nothing was changed.",
  signInAgain: "Your sign-in has expired. Nothing was changed. Sign in again.",
  unconfirmed:
    "We couldn't confirm whether this was done. Close this and look at Recently deleted before trying again.",
} as const;
