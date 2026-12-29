import { needsScript } from "../lib/copy";

/** Says why the button can't be pressed, only to a browser with scripts off. */
export function NeedsScript() {
  return (
    <noscript>
      <p className="text-sm">{needsScript}</p>
    </noscript>
  );
}
