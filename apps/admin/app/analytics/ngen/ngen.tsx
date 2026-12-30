import { AreaSkeleton } from "../../../components/shell/area-skeleton";
import { Button } from "@autoverse/ui";
import Form from "next/form";
import { FilterGo } from "../../../components/filter-go";
import Link from "../../../components/link";
import { Suspense } from "react";
import type { StaffMember } from "../../../lib/auth/decide";
import { marketName } from "../../../lib/shell/markets";
import { NativeSelect } from "../../leads/inbox/native-select";
import { ngenCopy as copy } from "./copy";
import { ngenView } from "./load";
import { NGEN_DAYS, ngenHref, type NgenQuery } from "./query";
import { Clients, Daily, Figures, Problems, Rankings, Steps } from "./sections";
import type { NgenView } from "./view";

// Analytics' third tab: what clients make in N-Gen, whose tokens end soon, and what didn't finish, from the
// same figures as the current admin's Studio analytics. Access, limits and settings aren't here: they are
// not analytics.

const PANEL = "admin-card border-admin-line text-dense rounded-lg border px-4 py-4";
const MUTED = "text-admin-ink-muted text-dense";

export function Ngen({ staff, query }: { staff: StaffMember; query: NgenQuery }) {
  return (
    <Suspense fallback={<AreaSkeleton area="analytics" label={copy.loading} />}>
      <Loaded staff={staff} query={query} />
    </Suspense>
  );
}

async function Loaded({ staff, query }: { staff: StaffMember; query: NgenQuery }) {
  const view = await ngenView(staff, query.days, query.client);
  if (view === "missing") return <p className={`${PANEL} text-admin-ink-muted`}>{copy.missing}</p>;
  if (!view)
    return (
      <p role="alert" className={`${PANEL} text-admin-error`}>
        {copy.failed}
      </p>
    );
  return (
    <>
      <Filters view={view} query={query} />
      <Notes view={view} query={query} />
      <Figures view={view} />
      {view.answer.names ? <Clients view={view} /> : null}
      <Steps view={view} />
      <Daily view={view} />
      <Rankings view={view} />
      <Problems view={view} />
    </>
  );
}

/** A form, so it works before any script runs. */
function Filters({ view, query }: { view: NgenView; query: NgenQuery }) {
  const named = view.answer.names;
  return (
    <Form action="/analytics" className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="tab" value="ngen" />
      <NativeSelect
        label={copy.period}
        showLabel
        name="days"
        defaultValue={String(query.days)}
        options={NGEN_DAYS.map((d) => ({ value: String(d), label: copy.periods[d] }))}
      />
      {named ? (
        <NativeSelect
          label={copy.client}
          showLabel
          name="client"
          defaultValue={view.chosen?.id ?? ""}
          options={[
            { value: "", label: copy.allClients },
            ...[...view.all]
              .sort((a, b) => Number(a.internal) - Number(b.internal))
              .map((c) => ({
                value: c.id,
                label: c.internal ? copy.ours(c.name ?? "") : (c.name ?? copy.former),
              })),
          ]}
        />
      ) : null}
      <FilterGo values={{ days: String(query.days), client: view.chosen?.id ?? "" }}>
        <Button type="submit" size="sm" variant="secondary" className="min-h-11">
          {copy.show}
        </Button>
      </FilterGo>
    </Form>
  );
}

function Notes({ view, query }: { view: NgenView; query: NgenQuery }) {
  const { market, carMap, chosen, ours } = view;
  return (
    <div className={`${MUTED} flex flex-col gap-1`}>
      <p className="flex flex-wrap items-center gap-x-2">
        <span>{copy.days}</span>
        {chosen?.internal ? <span>{copy.onlyOurs}</span> : null}
        {!chosen ? <span>{copy.oursApart}</span> : null}
        {!chosen && ours && view.answer.names ? (
          <Link
            href={ngenHref({ ...query, client: ours.id })}
            className="admin-link -my-3 inline-flex min-h-11 items-center"
          >
            {copy.seeOurs}
          </Link>
        ) : null}
      </p>
      {view.unknown ? <p role="status">{copy.noSuchClient}</p> : null}
      {view.answer.names ? null : <p>{copy.unnamed}</p>}
      {market ? (
        <p>
          {carMap === "ok" ? copy.market.chosen(marketName(market)) : copy.market.not[carMap]}{" "}
          {view.unplaced > 0 ? copy.market.unknown(view.unplaced) : null}
        </p>
      ) : null}
      {view.apart.length + view.failedApart > 0 ? (
        <p>
          {copy.market.apart(
            view.apart.reduce((n, r) => n + r.pictures, 0),
            view.failedApart,
          )}
        </p>
      ) : null}
    </div>
  );
}
