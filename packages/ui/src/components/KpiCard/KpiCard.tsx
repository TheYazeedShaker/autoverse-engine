import { cn } from "../../cn";
import { HelpTip } from "../HelpTip";

// KpiCard — one figure on an admin page, as the approved designs draw it: a small uppercase name, the
// figure large in tabular digits, and one short line under it. The line can carry a tone (good, bad,
// needs attention) from the admin's muted status colours; the tone is never the only signal, the
// words say it too. Help goes in a tooltip beside the name, never a paragraph.
//
// A card: pages lay KPI cards out in a grid with gap, never inside another card. The figure arrives
// formatted (the page knows its currency, unit and locale).

export type KpiTone = "neutral" | "success" | "warning" | "error";

export interface KpiCardProps {
  label: string;
  /** Already formatted: "14", "37%", "AED 1.2M". */
  value: string;
  /** One short line under the figure: "+18% vs last week". */
  meta?: string;
  /** The meta line's colour. Default neutral (muted ink). */
  tone?: KpiTone;
  /** Help for the figure, in a tooltip beside its name; `label` names its button. */
  help?: { label: string; text: string };
  className?: string;
}

const TONE: Record<KpiTone, string> = {
  neutral: "text-admin-ink-muted",
  success: "text-admin-success font-semibold",
  warning: "text-admin-warning font-semibold",
  error: "text-admin-error font-semibold",
};

export function KpiCard({ label, value, meta, tone = "neutral", help, className }: KpiCardProps) {
  return (
    <dl
      className={cn(
        "border-admin-line bg-admin-panel text-admin-ink flex min-w-0 flex-col gap-1 rounded-lg border px-4 py-3",
        className,
      )}
    >
      <dt className="text-admin-ink-muted flex items-center gap-1 text-xs font-semibold tracking-wide uppercase">
        <span className="min-w-0">{label}</span>
        {help ? (
          <HelpTip label={help.label} className="-my-3">
            {help.text}
          </HelpTip>
        ) : null}
      </dt>
      <dd className="text-2xl leading-tight font-semibold tabular-nums">{value}</dd>
      {meta ? <dd className={cn("text-xs", TONE[tone])}>{meta}</dd> : null}
    </dl>
  );
}
