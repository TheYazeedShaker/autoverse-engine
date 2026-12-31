import { AreaSkeleton } from "../../components/shell/area-skeleton";
import { KpiCard, Tabs } from "@autoverse/ui";
import Link from "../../components/link";
import { Suspense } from "react";
import type { StaffMember } from "../../lib/auth/decide";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { Notice, readDoors } from "../../lib/live/parts";
import { readLive, type LiveSites } from "../../lib/live/read";
import { readSides, sideKey, type CarSide } from "../../lib/live/sides";
import { dayWords, num } from "../../lib/live/words";
import { chosenMarket } from "../../lib/shell/context";
import { leftOutWords } from "../../lib/cars/directory";
import { marketName } from "../../lib/shell/markets";
import { CurrentAdminLink, FigureRow, LineList, type ListLine } from "../catalogue/view-parts";
import { whereCopy as copy } from "./copy";
import { SiteChanges, AddWebsite } from "./edit/changes";
import { sitesCopy } from "./edit/copy";
import { listsOf } from "./edit/rules";
import { buildLists, buildWhere, type Where } from "./model";
import { VIEWS, whereHref, type WhereQuery } from "./query";
import { readOpens } from "./read";
import { CarsTable, ListsTable, WebsitesTable } from "./tables";

// Where it's shown (A17): the websites that show each car, by website or by car, for the
// market in the top bar; and, for all markets, the lists and the stopped tries, which aren't kept by
// market. The lists are read live from today's configurator server. Behind admin_distribution_edit a website is
// allowed or blocked here (./edit), by who may change the area; otherwise in today's admin, which the button opens.

/** This area's page in today's admin. */
const CURRENT_PATH = "/admin/embeds";
/** Websites whose stopped tries get a line of their own. */
const TRIED = 3;

interface Props {
  query: WhereQuery;
  staff: StaffMember;
  /** admin_distribution_edit: websites are allowed and blocked here, by who may. */
  changes: boolean;
}

export function WhereShown(props: Props) {
  const { query } = props;
  return (
    <Suspense
      key={whereHref(query)}
      fallback={<AreaSkeleton area="distribution" label={copy.loading} />}
    >
      <Loaded {...props} />
    </Suspense>
  );
}

async function Loaded({ query, staff, changes }: Props) {
  const [supabase, log, market] = await Promise.all([
    serverClient(),
    requestLogger(),
    chosenMarket(staff.userId),
  ]);
  const [cars, opens, live, doors] = await Promise.all([
    readSides(supabase, market, log),
    readOpens(supabase, log),
    readLive("sites", log),
    readDoors(staff, CURRENT_PATH, supabase, log),
  ]);
  if (cars.kind !== "ok")
    return (
      <Notice retry={cars.kind === "failed" ? whereHref(query) : undefined}>
        {copy.failed[cars.kind]}
      </Notice>
    );
  if (cars.sides.length === 0)
    return <Notice>{market ? copy.noneInMarket(marketName(market)) : copy.noCars}</Notice>;

  const lists = live.kind === "ok" ? live.data : null;
  const where = opens && buildWhere(cars.sides, opens, lists, market);
  // Only with the lists there: a change says what the page showed.
  const edit =
    changes && doors.editor && lists
      ? listsOf(lists, opens && opensOf(buildWhere(cars.everywhere, opens, lists)))
      : null;
  const shown = where?.cars.filter((c) => !query.car || c.carId === query.car) ?? [];
  return (
    <SiteChanges lists={edit}>
      <div className="flex flex-wrap items-center gap-3">
        <Tabs
          label={copy.views.label}
          className="flex-1 basis-60"
          tabs={VIEWS.map((id) => ({
            id,
            label: copy.views[id],
            href: whereHref({ view: id, brand: query.brand }),
          }))}
          current={query.view}
          link={Link}
        />
        {edit ? (
          <AddWebsite />
        ) : !changes && doors.change ? (
          <CurrentAdminLink primary href={doors.change}>
            {copy.change}
          </CurrentAdminLink>
        ) : null}
      </div>
      <p className="text-admin-ink-muted text-dense">
        {edit
          ? market
            ? sitesCopy.marketIntro
            : sitesCopy.intro
          : changes
            ? copy.reading
            : copy.viewOnly}
      </p>
      {live.kind === "ok" ? null : (
        <Notice retry={live.kind === "failed" ? whereHref(query) : undefined}>
          {copy.gaps[live.kind]}
        </Notice>
      )}
      {lists && !lists.enforced ? <Notice>{copy.notEnforced}</Notice> : null}
      {where ? (
        <>
          {query.car ? null : (
            <>
              <Figures where={where} lists={market ? null : lists} />
              {lists ? (
                <LineList
                  title={copy.check.title}
                  empty={copy.check.empty}
                  lines={toCheck(
                    where,
                    market ? null : lists,
                    cars.everywhere,
                    edit
                      ? { href: `${whereHref({})}#website-lists` }
                      : doors.change && !changes
                        ? { href: doors.change, outside: true }
                        : {},
                  )}
                />
              ) : null}
            </>
          )}
          {query.view === "cars" ? (
            <CarsTable
              key={query.car}
              rows={shown}
              linked={doors.catalogue}
              brand={query.brand}
              car={query.car}
            />
          ) : (
            <WebsitesTable
              rows={where.websites}
              linked={doors.catalogue}
              brand={query.brand}
              show={query.show}
            />
          )}
          {query.car ? (
            <Link
              href={whereHref({ view: "cars" })}
              prefetch={false}
              className="admin-link text-dense inline-flex min-h-11 w-fit items-center"
            >
              {copy.cars.all}
            </Link>
          ) : where.notNamed + where.tooMany > 0 ? (
            <p className="text-admin-ink-muted text-dense">
              {copy.unlisted(where.notNamed, where.tooMany)}
            </p>
          ) : null}
        </>
      ) : (
        <Notice retry={whereHref(query)}>{copy.gaps.opens}</Notice>
      )}
      {where?.leftOut ? (
        <p className="text-admin-ink-muted text-dense">{leftOutWords(where.leftOut, "opens")}</p>
      ) : null}
      {query.view === "cars" || !lists ? null : market ? (
        <p className="text-admin-ink-muted text-dense">{copy.lists.market(marketName(market))}</p>
      ) : (
        <>
          <section id="website-lists" className="scroll-mt-20">
            <ListsTable rows={buildLists(lists)} />
          </section>
          <p className="text-admin-ink-muted text-dense">{copy.lists.note}</p>
        </>
      )}
    </SiteChanges>
  );
}

/** Every website's opens, in every market: a change counts for all of them. */
const opensOf = ({ websites }: Where) =>
  Object.fromEntries(websites.map((w) => [w.host, w.opens ?? 0]));

/** `lists` only for all markets: a count of a list is never shown beside one market's figures. */
function Figures({ where, lists }: { where: Where; lists: LiveSites | null }) {
  const f = copy.figures;
  const outside = where.websites.filter((w) => w.state !== "ours");
  const known = where.websites.every((w) => w.state !== null);
  const news = where.websites.filter((w) => w.state === "new").length;
  return (
    <FigureRow>
      <KpiCard label={f.websites} value={num(outside.length)} meta={f.days} />
      <KpiCard
        label={f.opens}
        value={num(outside.reduce((n, w) => n + (w.opens ?? 0), 0))}
        meta={f.days}
        help={{ label: f.about, text: f.help }}
      />
      {known ? (
        <KpiCard
          label={f.news}
          value={num(news)}
          meta={news > 0 ? f.check : f.none}
          tone={news > 0 ? "warning" : "success"}
        />
      ) : null}
      {lists ? (
        <KpiCard label={f.blocked} value={num(lists.blocked.length)} meta={f.everyBrand} />
      ) : null}
    </FigureRow>
  );
}

function toCheck(
  where: Where,
  lists: LiveSites | null,
  everywhere: readonly CarSide[],
  /** Where something is done about a stopped try. */
  act: { href?: string; outside?: boolean },
): ListLine[] {
  const c = copy.check;
  const news = where.websites.filter((w) => w.state === "new").length;
  const lines: ListLine[] =
    news > 0
      ? [
          {
            key: "new",
            count: news,
            label: c.news(news),
            note: c.newsNote,
            href: whereHref({ show: "new" }),
          },
        ]
      : [];
  const tried = lists?.attempts ?? [];
  for (const t of tried.filter((x) => x.host === null))
    lines.push({
      key: "unnamed",
      count: t.count,
      label: c.unnamed(t.count),
      ...(t.firstAt ? { note: c.since(dayWords(t.firstAt)) } : {}),
      // Its name isn't known, so there is nothing to do about it here.
      ...(act.outside ? act : {}),
    });
  const newest = tried
    .filter((t) => t.host !== null)
    .sort((a, b) => (b.lastAt ?? "").localeCompare(a.lastAt ?? ""));
  for (const t of newest.slice(0, TRIED)) {
    const key = t.lastCar && sideKey(t.lastCar.brand, t.lastCar.model);
    const car = everywhere.find((s) => s.key === key);
    lines.push({
      key: `tried ${t.host}`,
      count: t.count,
      label: c.tries(t.count, t.host ?? ""),
      ...(t.lastAt
        ? { note: c.last(dayWords(t.lastAt), car ? `${car.brandName} ${car.car}` : null) }
        : {}),
      ...act,
    });
  }
  return lines;
}
