// The countries a brand's market can be added for, with each one's money. A closed list, so nobody types a
// code: a country that isn't here is added to it. The language is asked, because a brand chooses it.

export const COUNTRIES: Record<string, string> = {
  AE: "AED",
  BH: "BHD",
  DZ: "DZD",
  EG: "EGP",
  IQ: "IQD",
  JO: "JOD",
  KW: "KWD",
  LY: "LYD",
  MA: "MAD",
  OM: "OMR",
  QA: "QAR",
  SA: "SAR",
  TN: "TND",
};

export const LANGUAGES = ["en", "ar"] as const;
export type Language = (typeof LANGUAGES)[number];
