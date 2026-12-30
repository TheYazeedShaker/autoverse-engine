import { Suspense, type ReactNode } from "react";
import { ngenView } from "../../../app/analytics/ngen/load";
import { ngenHref } from "../../../app/analytics/ngen/query";
import { ngenIsOpen } from "../../../app/analytics/ngen/request";
import type { Kind } from "../../../app/analytics/web/figures";
import { healthOf } from "../../../app/catalogue/groups";
import type { StaffMember } from "../../../lib/auth/decide";
import type { StaffArea } from "../../../lib/auth/roles";
import { count } from "../../../lib/commercial/words";
import { askBrochures, askCatalogue, askDays } from "../../../lib/overview/asks";
import { v2Copy } from "../../../lib/overview/copy-v2";
import { visitsOf } from "../../../lib/overview/week";
import { marketName } from "../../../lib/shell/markets";
import Link from "../../link";
import { Panel } from "../panel";
import { PAGES_HREF, pageVisits } from "./page-visits";
import { placesOf } from "./parts";

const copy = v2Copy.products;

const Number = ({ children, label }: { children: ReactNode; label: string }) => (
  <span className="min-w-0">
    <b className="block text-xl font-semibold tabular-nums">{children}</b>
    <span className="text-admin-ink-muted">{label}</span>
  </span>
);

function Product({
  name,
  href,
  numbers,
  note,
  bad = false,
}: {
  name: string;
  href: string | null;
  numbers: ReactNode;
  note: string | null;
  bad?: boolean;
}) {
  const face = (
    <>
      <b className="text-sm font-semibold">{name}</b>
      <span className="flex gap-6">{numbers}</span>
      {note ? <span className={bad ? "text-admin-error font-semibold" : ""}>{note}</span> : null}
    </>
  );
  const box = "flex h-full flex-col gap-2 px-4 py-3";
  return (
    <li className="border-admin-line -me-px -mb-px min-w-0 border-e border-b">
      {href ? (
        <Link
          href={href}
          prefetch={false}
          className={`${box} hover:bg-admin-well focus-visible:outline-admin-focus focus-visible:outline-2 focus-visible:-outline-offset-2`}
        >
          {face}
        </Link>
      ) : (
        <div className={box}>{face}</div>
      )}
    </li>
  );
}

/** What each of our products has and how much it is used; one nobody may open isn't there. */
export async function Products({
  staff,
  open,
}: {
  staff: StaffMember;
  open: ReadonlySet<StaffArea>;
}) {
  const [cars, analytics] = [open.has("catalogue"), open.has("analytics")];
  const [catalogue, brochures, days, places, ngen] = await Promise.all([
    cars ? askCatalogue(staff) : null,
    open.has("brochures") ? askBrochures(staff) : null,
    analytics ? askDays() : null,
    placesOf(staff),
    ngenIsOpen(staff).then((on) => (on ? ngenView(staff, 7, null) : "missing")),
  ]);
  const failed = (label: string) => <Number label={label}>{v2Copy.missing}</Number>;
  const sides = catalogue?.kind === "ok" ? catalogue.data.cars.flatMap((c) => c.sides) : null;
  const health = sides && healthOf(sides);
  const listed = catalogue?.kind === "ok" ? catalogue.data.cars : null;
  const lines = brochures && typeof brochures === "object" ? brochures.lines : null;
  const none = lines?.filter((l) => l.state === "none" && !l.work).length ?? 0;
  // Which cars the showroom has isn't known for a database without that read: then it isn't here.
  const chosen = places.market && marketName(places.market);
  const shown = listed?.filter((c) => c.showroom?.some((m) => chosen === null || m === chosen));
  const known = listed?.some((c) => c.showroom !== null);
  const inMarkets = [...new Set((shown ?? []).flatMap((c) => c.showroom ?? []))]
    .filter((m) => chosen === null || m === chosen)
    .sort();
  const users = ngen && ngen !== "missing" ? ngen.rows.filter((r) => r.tokens > 0) : [];
  const orgs = new Set(users.map((r) => r.client));
  const only =
    ngen && ngen !== "missing" && orgs.size === 1
      ? ngen.clients.find((c) => orgs.has(c.id))?.name
      : null;
  const pages = (kind: Kind) =>
    analytics ? (
      <Suspense fallback={failed(copy.visits)}>
        <PageVisits staff={staff} kind={kind} />
      </Suspense>
    ) : null;
  return (
    <Panel id="overview-products" title={copy.title}>
      <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))]">
        {cars ? (
          <Product
            name={copy.configurators}
            href="/catalogue"
            numbers={
              <>
                {sides ? (
                  <Number label={copy.live}>{count(sides.length)}</Number>
                ) : (
                  failed(copy.live)
                )}
                {days ? (
                  days.rows ? (
                    <Number label={copy.visits7}>
                      {count(visitsOf(days.rows, places.scope.has, days.dates).week)}
                    </Number>
                  ) : (
                    failed(copy.visits7)
                  )
                ) : null}
              </>
            }
            note={
              !sides
                ? v2Copy.failed
                : health && health.failing > 0
                  ? copy.notWorking(health.failing)
                  : health
                    ? health.unchecked > 0
                      ? v2Copy.status.unchecked(health.unchecked)
                      : copy.allWorking
                    : null
            }
            bad={!sides || (health?.failing ?? 0) > 0}
          />
        ) : null}
        {brochures && brochures !== "missing" ? (
          <Product
            name={copy.brochures}
            href="/brochures"
            numbers={
              <>
                {lines ? (
                  <Number label={copy.published}>
                    {count(lines.filter((l) => l.state === "published").length)}
                  </Number>
                ) : (
                  failed(copy.published)
                )}
                {pages("brochure")}
              </>
            }
            note={lines ? (none > 0 ? copy.noBrochure(none) : copy.everyCar) : v2Copy.failed}
            bad={!lines}
          />
        ) : null}
        {known ? (
          <Product
            name={copy.showrooms}
            href={analytics ? PAGES_HREF.showroom : null}
            numbers={
              <>
                <Number label={copy.cars}>{count(shown?.length ?? 0)}</Number>
                {pages("showroom")}
              </>
            }
            note={inMarkets.length > 0 ? copy.inMarkets(inMarkets.join(", ")) : copy.notShown}
          />
        ) : null}
        {ngen === "missing" ? null : (
          <Product
            name={copy.nGen}
            href={ngenHref({ days: 7 })}
            numbers={
              ngen ? (
                <>
                  <Number label={copy.clients}>{count(ngen.clients.length)}</Number>
                  <Number label={copy.tokens}>{count(ngen.totals.tokens)}</Number>
                </>
              ) : (
                failed(copy.tokens)
              )
            }
            note={
              !ngen
                ? v2Copy.failed
                : orgs.size === 0
                  ? copy.unused
                  : only
                    ? copy.by(only)
                    : copy.byMany(orgs.size)
            }
            bad={!ngen}
          />
        )}
      </ul>
    </Panel>
  );
}

/** Asked of another service, so it never holds the others up. */
async function PageVisits({ staff, kind }: { staff: StaffMember; kind: Kind }) {
  const visits = await pageVisits(staff, kind);
  if (visits === "off") return null;
  return visits === null ? (
    <Number label={v2Copy.failed}>{v2Copy.missing}</Number>
  ) : (
    <Number label={visits.since ? copy.visitsSince(visits.since) : copy.visits}>
      {count(visits.visits)}
    </Number>
  );
}
