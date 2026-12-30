import { changeOf } from "../figures";
import { shiftDay, type AnalyticsQuery } from "../query";
import { audienceOf, buttonsOf, pageOf } from "../web/figures";
import type { WebRows } from "../web/posthog";
import { nameOf } from "../words";
import { pagesCopy as copy } from "./copy";
import {
  PAGE_GROUPS,
  type Chosen,
  type LatestVisit,
  type OurPages,
  type PageGroup,
  type Share,
} from "./model";
import type { LatestRows, PageRows } from "./posthog";

// PostHog's rows as the tab's figures. Pure.

type Total = PageRows["our_pages_totals"][number];
const NOTHING: Total = ["", "now", 0, 0, 0, 0, 0, null, 0, 0, 0, ""];

/** ClickHouse's "2026-12-30 09:42:00.123" in UTC; its zero is 1970, which is never. */
const moment = (text: string) => {
  const at = new Date(`${text.slice(0, 19).replace(" ", "T")}Z`);
  return at.getTime() > 0 ? at.toISOString() : null;
};
const secondsOf = ([, , , , , , , , , measured, middle]: Total) => (measured > 0 ? middle : null);
const short = (text: string) => (text.length > 80 ? `${text.slice(0, 80)}…` : text);
const LANGUAGE = new Intl.DisplayNames("en", { type: "language" });

/** A page's name, from its own label or its address; null for one we don't have. */
export function pageName(
  group: PageGroup,
  page: string,
  model: string | null,
): { name: string; detail: string | null } | null {
  switch (group) {
    case "brochures":
      return pageOf("brochure", page, model);
    case "showroom":
      return pageOf("showroom", page, model);
    case "pitch":
      return page === "intro"
        ? { name: copy.names.intro, detail: null }
        : page === "investor"
          ? { name: copy.names.full, detail: null }
          : null;
    case "profile":
    case "pricing":
      return { name: copy.groups[group], detail: null };
    case "website": {
      // "/de/projects/one": the language, then the page.
      const [, code, rest = ""] = /^\/(?:(zh|de|es|fr|it)(?=\/|$))?(.*)$/.exec(page) ?? [];
      if (!/^[a-z0-9/-]*$/.test(rest) || !page.startsWith("/")) return null;
      const parts = rest.split("/").filter(Boolean);
      const last = parts.at(-1);
      return {
        name: last ? short(nameOf(last, "model")) : copy.names.home,
        detail:
          [parts.length > 1 ? nameOf(parts[0]!, "model") : null, code && LANGUAGE.of(code)]
            .filter(Boolean)
            .join(" · ") || null,
      };
    }
  }
}

/** The rows of the brochures' or the showroom's pages as the second tab's own table takes them. */
export const asWebRows = (rows: PageRows["our_pages_totals"]): WebRows["admin_page_visits"] =>
  rows.flatMap(([scope, period, visits, visitors, configurator, gallery, buttons, model]) => {
    const kind = scope.startsWith("brochures") ? "brochure" : "showroom";
    if (!/^(brochures|showroom)( |$)/.test(scope)) return [];
    const own = scope.replace(/^(brochures|showroom)/, kind);
    return [[own, period, visits, visitors, configurator, gallery, buttons, model]];
  });

/** The first day of what is chosen; for all, of the first group that was counted. */
function sinceOf(chosen: Chosen, rows: PageRows["our_pages_since"]): string | null {
  const days = rows.filter(([g]) => chosen === "all" || g === chosen).map(([, day]) => day);
  return days.sort()[0] ?? null;
}

export function ourPages(
  chosen: Chosen,
  rows: PageRows,
  query: Pick<AnalyticsQuery, "from" | "to" | "days" | "previousFrom">,
): OurPages {
  const since = new Map(rows.our_pages_since);
  const total = (scope: string, period: "now" | "before") =>
    rows.our_pages_totals.find((r) => r[0] === scope && r[1] === period) ?? NOTHING;
  // A comparison is fair only when everything in it was counted from the start of the period before.
  const whole = (group: PageGroup) => (since.get(group) ?? "9999") <= query.previousFrom;
  const comparable = chosen === "all" ? [...since.keys()].every(whole) : whole(chosen);

  const [now, before] = [total(chosen, "now"), total(chosen, "before")];
  const visits = now[2];
  const audience = rows.our_pages_audience
    .filter(([scope]) => scope === chosen)
    .map(([, what, n]): [string, number] => [what, n]);
  const shares = (what: string, name = (n: string) => n): Share[] => {
    const all = new Map<string, number>();
    for (const r of audienceOf(what as "device", audience)) {
      const key = name(r.name);
      all.set(key, (all.get(key) ?? 0) + r.visits);
    }
    const sum = [...all.values()].reduce((a, b) => a + b, 0);
    return [...all].map(([n, v]) => ({ name: n, visits: v, share: (v / sum) * 100 }));
  };
  const devices = shares("device");
  const first = sinceOf(chosen, rows.our_pages_since);
  const perDay = new Map(
    rows.our_pages_days.filter(([scope]) => scope === chosen).map(([, day, n]) => [day, n]),
  );
  // Before the first day counted there is no figure; after it, a day without a row is a true 0.
  const dayOf = (day: string) => (first && day >= first ? (perDay.get(day) ?? 0) : null);
  const mine = (group: PageGroup) => chosen === "all" || group === chosen;
  const problems = rows.our_pages_problems.filter(([g]) => mine(g));

  return {
    since: first,
    figures: {
      visits,
      visitors: now[3],
      visitsChange: changeOf(visits, before[2], comparable),
      visitorsChange: changeOf(now[3], before[3], comparable),
      seconds: secondsOf(now),
      measured: now[9],
      openings: now[8],
      phones: visits > 0 ? (devices.find((d) => d.name === "Mobile") ?? NO_PHONES) : null,
    },
    days: Array.from({ length: query.days }, (_, i) => ({
      day: shiftDay(query.from, i),
      now: dayOf(shiftDay(query.from, i)),
      before: dayOf(shiftDay(query.previousFrom, i)),
    })),
    groups:
      chosen === "all"
        ? PAGE_GROUPS.map((group) => {
            const first = since.get(group);
            if (!first) return { group, since: null, figures: null };
            const [g, was] = [total(group, "now"), total(group, "before")];
            return {
              group,
              since: first > query.from ? first : null,
              figures: {
                visits: g[2],
                visitors: g[3],
                seconds: secondsOf(g),
                lastAt: moment(g[11]) ?? moment(was[11]),
                change: changeOf(g[2], was[2], whole(group)),
              },
            };
          })
        : [],
    pages:
      chosen === "all"
        ? []
        : rows.our_pages_totals
            .flatMap((r) => {
              if (r[1] !== "now" || !r[0].startsWith(`${chosen} `) || r[2] === 0) return [];
              const page = pageName(chosen, r[0].slice(chosen.length + 1), r[7]);
              if (!page) return [];
              const change = changeOf(r[2], total(r[0], "before")[2], comparable);
              const seconds = secondsOf(r);
              return [{ key: r[0], ...page, visits: r[2], visitors: r[3], seconds, change }];
            })
            .sort((a, b) => b.visits - a.visits || a.name.localeCompare(b.name)),
    reach:
      chosen === "all" || !["profile", "brochures", "showroom"].includes(chosen)
        ? null
        : rows.our_pages_sections
            .filter(([g]) => g === chosen)
            // The profile's in reading order; the others, which have none, by how many reached them.
            .sort((a, b) => a[2] - b[2] || b[3] - a[3])
            .map(([, name, , n]) => ({
              name: short(chosen === "profile" ? name : nameOf(name, "model")),
              visits: n,
              share: visits > 0 ? Math.min(100, (n / visits) * 100) : 0,
            })),
    from: shares("from", (n) =>
      n === "" || n === "$direct" ? "" : short(n.replace(/^www\./, "")),
    ),
    campaigns: audience
      .filter(([what]) => what.startsWith("campaign ") && what !== "campaign ")
      .map(([what, n]) => ({
        name: short(what.slice("campaign ".length)),
        visits: n,
        share: visits > 0 ? Math.min(100, (n / visits) * 100) : 0,
      })),
    languages: shares("language", (n) => {
      const code = /^([a-z]{2,3})(?:-|$)/i.exec(n)?.[1];
      return code ? (LANGUAGE.of(code.toLowerCase()) ?? code) : "";
    }),
    countries: shares("country"),
    devices,
    buttons: buttonsOf(
      rows.our_pages_buttons
        .filter(([g]) => mine(g))
        .map(([, label, href, period, n]) => ["brochure", label, href, period, n]),
      comparable,
    ).map(({ now: clicks, ...b }) => ({ ...b, clicks })),
    problems:
      chosen === "all" || chosen === "pitch" || chosen === "pricing"
        ? problems.flatMap(([g, page, dead, repeated]) => {
            const named = pageName(g, page, null);
            if (!named) return [];
            const name = g === "pitch" ? `${copy.groups.pitch}: ${named.name}` : named.name;
            return [{ page: name, dead, repeated }];
          })
        : null,
  };
}

/** The newest visits to one group. */
export const latestOf = (group: "pitch" | "profile", rows: LatestRows): LatestVisit[] =>
  rows.flatMap(([g, page, at, country, device, measured, seconds, furthest, all], i) => {
    const named = g === group ? pageName(g, page, null) : null;
    const when = moment(at);
    if (!named || !when) return [];
    return [
      {
        key: String(i),
        at: when,
        page: named.name,
        country,
        device,
        seconds: measured > 0 ? seconds : null,
        read: all > 0 ? Math.min(100, Math.round((furthest / all) * 100)) : null,
      },
    ];
  });

const NO_PHONES: Share = { name: "Mobile", visits: 0, share: 0 };
