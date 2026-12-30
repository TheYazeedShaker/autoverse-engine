/**
 * What somebody typed as a number, without the commas that group its thousands. Any other comma stays, so the number
 * is refused: "99,50" is never read as 9950.
 */
export const withoutGroups = (text: string) =>
  /^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(text.trim()) ? text.trim().replaceAll(",", "") : text.trim();
