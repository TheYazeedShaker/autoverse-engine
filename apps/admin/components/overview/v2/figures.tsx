import { KpiCard } from "@autoverse/ui";
import type { ReactNode } from "react";
import { ngenView } from "../../../app/analytics/ngen/load";
import { ngenHref } from "../../../app/analytics/ngen/query";
import { ngenIsOpen } from "../../../app/analytics/ngen/request";
import { analyticsHref } from "../../../app/analytics/query";
import { percent } from "../../../app/analytics/words";
import { hostingAndAi, totalOf } from "../../../app/finance/model";
import { aboutWords, figureWords } from "../../../app/finance/money";
import type { StaffMember } from "../../../lib/auth/decide";
import type { StaffArea } from "../../../lib/auth/roles";
import { count } from "../../../lib/commercial/words";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../../lib/flags";
import { clientLines } from "../../../lib/overview/ahead";
import { askCatalogue, askDays, askLeads, askMoney } from "../../../lib/overview/asks";
import { v2Copy } from "../../../lib/overview/copy-v2";
import { requestAlerts } from "../../../lib/overview/request";
import type { Figure } from "../../../lib/overview/roles";
import { ALERTS_READ } from "../../../lib/overview/sections";
import { topOf } from "../../../lib/overview/week";
import { systemHref } from "../../../app/system/query";
import Link from "../../link";
import { carName, clientsHere } from "./names";
import { PAGES_HREF, pageVisits } from "./page-visits";
import { placesOf } from "./parts";

// The row of figures a role gets, each a link to the page it is from. One that couldn't be read says so.

const copy = v2Copy.figures;
type Card = Pick<React.ComponentProps<typeof KpiCard>, "value" | "meta" | "tone">;
type Made = (Card & { label: string; href: string | null }) | null;
const FAILED = { value: v2Copy.missing, meta: v2Copy.failed, tone: "error" } as const;

const MAKERS: Record<Figure, (staff: StaffMember, open: ReadonlySet<StaffArea>) => Promise<Made>> =
  {
    async leads(staff) {
      const read = await askLeads(staff);
      const base = { label: copy.leads, href: "/leads" };
      if (read.kind !== "ok") return { ...base, ...FAILED };
      const { figures, sources } = read.data;
      const whole = !Object.values(sources).includes("failed");
      return {
        ...base,
        value: count(figures.thisMonth),
        meta: whole ? copy.leadsNote(count(figures.monthBefore)) : copy.leadsPart,
        tone: whole ? "neutral" : "error",
      };
    },
    async clients(staff) {
      const clients = await clientsHere(staff);
      const base = { label: copy.clients, href: "/clients" };
      if (!clients) return { ...base, ...FAILED };
      const { active, trial } = clientLines(clients, null);
      return { ...base, value: count(active + trial), meta: copy.clientsNote(active, trial) };
    },
    async invoiced() {
      const { invoiced, invoicedBefore } = await askMoney();
      const base = { label: copy.invoiced, href: "/finance" };
      if (invoiced.kind !== "ok") return { ...base, ...FAILED };
      return {
        ...base,
        value: figureWords(totalOf(invoiced.data, "invoiced")),
        ...(invoicedBefore.kind === "ok"
          ? { meta: copy.lastMonth(aboutWords(totalOf(invoicedBefore.data, "invoiced"))) }
          : {}),
      };
    },
    async costs() {
      const { costs, month, before } = await askMoney();
      const base = { label: copy.costs, href: "/finance" };
      if (costs.kind !== "ok") return { ...base, ...FAILED };
      const [spent, was] = [hostingAndAi(costs.data, month), hostingAndAi(costs.data, before)];
      return {
        ...base,
        value: spent ? figureWords(spent) : v2Copy.missing,
        meta: was ? copy.lastMonth(aboutWords(was)) : spent ? undefined : copy.noCosts,
      };
    },
    async brochureVisits(staff) {
      const visits = await pageVisits(staff, "brochure");
      if (visits === "off") return null;
      const base = { label: copy.brochureVisits, href: PAGES_HREF.brochure };
      return visits === null
        ? { ...base, ...FAILED }
        : {
            ...base,
            value: count(visits.visits),
            meta: visits.since ? v2Copy.since(visits.since) : v2Copy.days30,
          };
    },
    async mostUsed(staff, open) {
      const [{ dates, rows }, places, catalogue] = await Promise.all([
        askDays(),
        placesOf(staff),
        open.has("catalogue") ? askCatalogue(staff) : null,
      ]);
      const base = { label: copy.mostUsed };
      const period = { key: "custom", from: dates.week[0], to: dates.week[1] } as const;
      if (!rows) return { ...base, href: analyticsHref(period, {}), ...FAILED };
      const top = topOf(rows, places.scope.has, places.directory, dates);
      if (!top)
        return {
          ...base,
          href: analyticsHref(period, {}),
          value: v2Copy.missing,
          meta: copy.nobody,
        };
      const { brand, name } = carName(top.car, top, places, catalogue);
      return {
        ...base,
        href: analyticsHref(period, { car: top.car }),
        value: `${brand} ${name}`,
        meta: copy.mostUsedNote(count(top.visits)),
      };
    },
    async alerts() {
      const [alerts, linked] = await Promise.all([
        requestAlerts(),
        isFlagEnabled(FLAGS.adminSystem, ADMIN_DISTINCT_ID),
      ]);
      if (alerts.state === "hidden") return null;
      const base = { label: copy.alerts, href: linked ? systemHref("alerts") : null };
      if (alerts.state === "failed") return { ...base, ...FAILED };
      const unread = alerts.data.filter((a) => !a.read);
      return {
        ...base,
        value: unread.length >= ALERTS_READ ? `${ALERTS_READ}+` : count(unread.length),
        meta: unread.length > 0 ? copy.unread : copy.read,
        tone: unread.some((a) => a.level === "bad") ? "error" : "neutral",
      };
    },
    async checks(staff, open) {
      if (!open.has("catalogue")) return null;
      const [catalogue, linked] = await Promise.all([
        askCatalogue(staff),
        isFlagEnabled(FLAGS.adminSystem, ADMIN_DISTINCT_ID),
      ]);
      const base = { label: copy.checks, href: linked ? systemHref("configurators") : null };
      if (catalogue.kind !== "ok" || catalogue.data.failed.includes("health"))
        return { ...base, ...FAILED };
      const sides = catalogue.data.cars.flatMap((c) => c.sides);
      const [checks, ok] = [
        sides.reduce((n, s) => n + s.checks, 0),
        sides.reduce((n, s) => n + s.ok, 0),
      ];
      // Rounded down: 100% is only ever every check.
      return checks === 0
        ? { ...base, value: v2Copy.missing, meta: copy.noChecks }
        : {
            ...base,
            value: percent(Math.floor((1000 * ok) / checks) / 10),
            meta: copy.checksNote,
          };
    },
    async unfinished(staff) {
      if (!(await ngenIsOpen(staff))) return null;
      const view = await ngenView(staff, 7, null);
      if (view === "missing") return null;
      const base = { label: copy.unfinished, href: ngenHref({ days: 7 }) };
      return view
        ? {
            ...base,
            value: count(view.totals.failed),
            meta: copy.unfinishedNote(count(view.totals.asked)),
          }
        : { ...base, ...FAILED };
    },
  };

export async function BusinessFigures({
  staff,
  open,
  figures,
}: {
  staff: StaffMember;
  open: ReadonlySet<StaffArea>;
  figures: readonly Figure[];
}) {
  const made = await Promise.all(figures.map((f) => MAKERS[f](staff, open)));
  const cards = made.flatMap((card, i): ReactNode[] => {
    if (!card) return [];
    const { href, ...rest } = card;
    const face = <KpiCard className="h-full" {...rest} />;
    return [
      href ? (
        <Link
          key={figures[i]}
          href={href}
          prefetch={false}
          className="focus-visible:outline-admin-focus hover:[&_dl]:bg-admin-well rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {face}
        </Link>
      ) : (
        <div key={figures[i]}>{face}</div>
      ),
    ];
  });
  return cards.length > 0 ? (
    <section
      aria-label={copy.label}
      className="grid grid-cols-2 gap-3 xl:grid-cols-[repeat(auto-fit,minmax(13rem,1fr))] [&_dd]:whitespace-pre-line max-xl:[&>:last-child:nth-child(odd)]:col-span-2"
    >
      {cards}
    </section>
  ) : null;
}
