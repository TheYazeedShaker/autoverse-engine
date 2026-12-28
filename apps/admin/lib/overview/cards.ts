import type { OverviewFigures } from "./figures";
import { overviewCopy as copy } from "./copy";

// The figures as the design's KPI cards: four at most, in the design's order, each formatted. A card
// the person may not see isn't in the list, so it isn't in the page either.

export interface OverviewCard {
  key: "opened" | "used" | "leads" | "sessions";
  label: string;
  help: string;
  value: string;
  meta?: string;
  failed?: boolean;
}

const number = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });
const percent = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 0 });
const small = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });

/** An average: one decimal under 10, where a whole number would hide most of it. */
const average = (n: number) => copy.average((n < 10 ? small : number).format(n));

export function duration(seconds: number): string {
  const whole = Math.round(seconds);
  const minutes = Math.floor(whole / 60);
  return minutes > 0 ? `${minutes}m ${whole % 60}s` : `${whole}s`;
}

const line = (...parts: (string | null)[]) =>
  parts.filter((p) => p !== null).join(" · ") || undefined;

export function overviewCards({ visits, leads }: OverviewFigures): OverviewCard[] {
  const base = (key: OverviewCard["key"]) => ({
    key,
    label: copy[key].label,
    help: copy[key].help,
    value: copy.missing as string,
  });
  const failed = (key: OverviewCard["key"]) => ({ ...base(key), meta: copy.failed, failed: true });

  const visitCards = (): Partial<Record<OverviewCard["key"], OverviewCard>> => {
    if (visits.state === "hidden") return {};
    if (visits.state === "failed")
      return { opened: failed("opened"), used: failed("used"), sessions: failed("sessions") };
    const { today, averageOpens } = visits.data;
    const averageLine = averageOpens === null ? null : average(averageOpens);
    if (!today)
      return {
        opened: { ...base("opened"), meta: line(copy.notYet, averageLine) },
        used: { ...base("used"), meta: copy.notYet },
        sessions: { ...base("sessions"), meta: copy.notYet },
      };
    return {
      opened: {
        ...base("opened"),
        value: number.format(today.opens),
        meta: line(copy.opened.brands(today.brandsOpened), averageLine),
      },
      used: {
        ...base("used"),
        value: number.format(today.used),
        meta: line(
          copy.used.models(today.modelsUsed),
          today.seen === null ? null : copy.used.seen(number.format(today.seen)),
        ),
      },
      sessions: {
        ...base("sessions"),
        value: number.format(today.sessions),
        meta: line(
          today.averageSeconds === null
            ? null
            : copy.sessions.average(duration(today.averageSeconds)),
          today.phoneShare === null ? null : copy.sessions.phones(percent.format(today.phoneShare)),
        ),
      },
    };
  };

  const leadsCard = (): OverviewCard | undefined => {
    if (leads.state === "hidden") return undefined;
    if (leads.state === "failed") return failed("leads");
    const { today, dailyAverage } = leads.data;
    return {
      ...base("leads"),
      value: number.format(today),
      meta: dailyAverage === null ? undefined : average(dailyAverage),
    };
  };

  const v = visitCards();
  return [v.opened, v.used, leadsCard(), v.sessions].filter((c) => c !== undefined);
}
