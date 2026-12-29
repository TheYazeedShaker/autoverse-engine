import { KpiCard, Tabs } from "@autoverse/ui";
import Link from "next/link";
import { Suspense } from "react";
import type { StaffMember } from "../../lib/auth/decide";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { Notice, PANEL, readDoors } from "../../lib/live/parts";
import { readLive } from "../../lib/live/read";
import { readSides } from "../../lib/live/sides";
import { num } from "../../lib/live/words";
import { chosenMarket } from "../../lib/shell/context";
import { marketName } from "../../lib/shell/markets";
import { CurrentAdminLink, FigureRow } from "../catalogue/view-parts";
import { protectionCopy as copy } from "./copy";
import { buildPictures, byBrand, type PictureRow } from "./model";
import { protectionHref, VIEWS, type ProtectionQuery } from "./query";
import { BrandsTable, CarsTable } from "./tables";

// Protection (A19), view only: whether each car's pictures are protected in each of its markets, with the
// version and the dates of its key, for the market in the top bar. All of it is read live from today's
// configurator server, which decides it partly by its own settings; it never sends a key.

const CURRENT_PATH = "/admin/protection";

export function Protection({ query, staff }: { query: ProtectionQuery; staff: StaffMember }) {
  return (
    <Suspense
      key={protectionHref(query)}
      fallback={
        <p role="status" className={`${PANEL} text-admin-ink-muted`}>
          {copy.loading}
        </p>
      }
    >
      <Loaded query={query} staff={staff} />
    </Suspense>
  );
}

async function Loaded({ query, staff }: { query: ProtectionQuery; staff: StaffMember }) {
  const [supabase, log, market] = await Promise.all([
    serverClient(),
    requestLogger(),
    chosenMarket(staff.userId),
  ]);
  const [cars, live, doors] = await Promise.all([
    readSides(supabase, market, log),
    readLive("protection", log),
    readDoors(staff, "protection", CURRENT_PATH, supabase, log),
  ]);
  const again = protectionHref(query);
  if (cars.kind !== "ok")
    return (
      <Notice retry={cars.kind === "failed" ? again : undefined}>{copy.failed[cars.kind]}</Notice>
    );
  if (cars.sides.length === 0)
    return <Notice>{market ? copy.noneInMarket(marketName(market)) : copy.noCars}</Notice>;

  const rows = live.kind === "ok" && live.data.known ? buildPictures(cars.sides, live.data) : null;
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <Tabs
          label={copy.views.label}
          className="flex-1 basis-60"
          tabs={VIEWS.map((id) => ({
            id,
            label: copy.views[id],
            href: protectionHref({ view: id, show: query.show }),
          }))}
          current={query.view}
          link={Link}
        />
        {doors.change ? (
          <CurrentAdminLink primary href={doors.change}>
            {copy.change}
          </CurrentAdminLink>
        ) : null}
      </div>
      <p className="text-admin-ink-muted text-dense">{copy.viewOnly}</p>
      {live.kind !== "ok" ? (
        <Notice retry={live.kind === "failed" ? again : undefined}>{copy.live[live.kind]}</Notice>
      ) : rows === null ? (
        <Notice retry={again}>{copy.live.not_known}</Notice>
      ) : (
        <>
          <Figures rows={rows} />
          {query.view === "cars" ? (
            <>
              {live.data.keyDates ? null : <Notice>{copy.noKeyDates}</Notice>}
              <CarsTable
                rows={rows}
                linked={doors.catalogue}
                show={query.show}
                brand={query.brand}
              />
            </>
          ) : (
            <BrandsTable
              rows={byBrand(rows.filter((r) => r.state !== "unknown"))}
              linked={doors.catalogue}
              show={query.show}
            />
          )}
        </>
      )}
    </>
  );
}

function Figures({ rows }: { rows: readonly PictureRow[] }) {
  const f = copy.figures;
  const known = rows.filter((r) => r.state !== "unknown");
  const done = known.filter((r) => r.state === "protected").length;
  const left = known.length - done;
  const again = known.filter(
    (r) => r.needsRetry || r.reason === "failed" || r.reason === "unfinished",
  ).length;
  return (
    <FigureRow>
      <KpiCard label={f.done} value={f.of(done, known.length)} meta={f.configurators} />
      <KpiCard
        label={f.left}
        value={num(left)}
        meta={left > 0 ? f.next : f.none}
        tone={left > 0 ? "warning" : "success"}
      />
      {again > 0 ? (
        <KpiCard label={f.attention} value={num(again)} meta={f.attentionNote} tone="warning" />
      ) : null}
    </FigureRow>
  );
}
