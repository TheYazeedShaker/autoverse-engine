/** What a brochure is made of, as the database names it. Apart from read.ts, so the browser can have it. */
export const BROCHURE_PARTS = ["text", "photos", "figures", "design"] as const;
export type BrochurePart = (typeof BROCHURE_PARTS)[number];
