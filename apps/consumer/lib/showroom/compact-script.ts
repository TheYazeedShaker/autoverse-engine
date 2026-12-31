// The visit's compact view, known before the cards are drawn. Without it every card would come open and
// shut only once the page's scripts had run, moving what a returning visitor was looking at.

/** "1" while the pill is pressed. In the visitor's own browser, for the visit; never sent anywhere. */
export const COMPACT_STORAGE_KEY = "av-compact-view";

/** On <html> from the script until the chevrons say the same themselves (compact-view.tsx). */
export const COMPACT_ATTRIBUTE = "data-compact-view";

/**
 * Runs before the range is parsed. It is rendered as an inline script, so it must stay a CONSTANT:
 * never build it from props, request or brand data (as INTRO_CURTAIN_SCRIPT, ADR 0026).
 */
export const COMPACT_VIEW_SCRIPT = `try{if(sessionStorage.getItem(${JSON.stringify(
  COMPACT_STORAGE_KEY,
)})==="1")document.documentElement.setAttribute(${JSON.stringify(COMPACT_ATTRIBUTE)},"")}catch(e){}`;
