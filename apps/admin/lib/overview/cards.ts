import type { OverviewFigures } from "./figures";
import { overviewCopy as copy } from "./copy";

// The figures as the design's KPI cards: four at most, each formatted. Used comes first and opened after
// the leads: a page can open a configurator nobody touches. A card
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
    const { today, averageUsed } = visits.data;
    const averageLine =
      averageUsed === null ? null : averageUsed === "mixed" ? copy.mixed : average(averageUsed);
    if (!today)
      return {
        opened: { ...base("opened"), meta: copy.notYet },
        used: { ...base("used"), meta: line(copy.notYet, averageLine) },
        sessions: { ...base("sessions"), meta: copy.notYet },
      };
    return {
      opened: {
        ...base("opened"),
        value: number.format(today.opens),
        meta: line(
          copy.opened.brands(today.brandsOpened),
          today.seen === null ? null : copy.opened.seen(number.format(today.seen)),
        ),
      },
      used: {
        ...base("used"),
        value: number.format(today.used),
        meta: line(copy.used.models(today.modelsUsed), averageLine),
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
    if (leads.data === "mixed") return { ...base("leads"), meta: copy.leads.mixed };
    const { today, dailyAverage } = leads.data;
    return {
      ...base("leads"),
      value: number.format(today),
      meta: dailyAverage === null ? undefined : average(dailyAverage),
    };
  };

  const v = visitCards();
  return [v.used, leadsCard(), v.opened, v.sessions].filter((c) => c !== undefined);
}
