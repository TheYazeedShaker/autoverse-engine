"use client";

import { Button, CopyButton, Icon } from "@autoverse/ui";
import { ChevronRight, Search } from "lucide-react";
import { useDeferredValue, useState, type ReactNode } from "react";
import { CarPicture } from "../../../components/car-picture";
import Link from "../../../components/link";
import { NameLink } from "../../../components/name-link";
import { BROCHURE_PARTS } from "../../../lib/brochures/parts";
import { NativeSelect } from "../../leads/inbox/native-select";
import { brochuresCopy } from "../copy";
import { inFilter, type Line } from "../line";
import { boardHref, type BrochuresQuery, type Filter } from "../query";
import { boardCopy as copy } from "./copy";
import { byBrand, leftWords, linesIn, startNext, toFinish, type BrandGroup } from "./groups";

// The brochures by what to do (owner's design, 2026-12-30): finish what is started, then what is live, what
// was taken down, what to start next, and every car by brand. The page gives it every line of the chosen
// market, so nothing here asks the server again; the state and the brand are kept in the address.

const NEW_TAB = { target: "_blank", rel: "noopener noreferrer" } as const;
const PANEL = "admin-card border-admin-line text-dense min-w-0 overflow-hidden rounded-lg border";
const GRID = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))] gap-4";
const QUIET = "text-admin-ink-muted";
const whose = (l: Line) => `${l.name}, ${l.marketName}`;
const where = (l: Line) => `${l.brandName}, ${l.marketName}`;

export function Board({
  lines,
  first,
  byUse,
  hasVisits,
  since,
}: {
  lines: Line[];
  first: BrochuresQuery;
  byUse: boolean;
  hasVisits: boolean;
  /** The visits aren't 30 full days yet. */
  since: boolean;
}) {
  const brands = [...new Map(lines.map((l) => [l.brand, l.brandName]))].sort((a, b) =>
    a[1].localeCompare(b[1], "en"),
  );
  const [state, setState] = useState<Filter | "">(first.state);
  const [brand, setBrand] = useState(brands.some(([b]) => b === first.brand) ? first.brand : "");
  const [typed, setTyped] = useState("");
  const search = useDeferredValue(typed);

  /** The address says what is shown, so it can be shared and reloaded; nothing is asked for again. */
  function choose(next: BrochuresQuery) {
    setState(next.state);
    setBrand(next.brand);
    window.history.replaceState(null, "", boardHref(next));
  }

  const mine = linesIn(lines, { brand, search });
  const count = (filter: Filter | "") => mine.filter((l) => inFilter(l, filter)).length;
  const on = (filter: Filter) => state === "" || state === filter;
  const work = on("work") ? toFinish(mine) : [];
  const live = on("published") ? mine.filter((l) => l.state === "published") : [];
  const down = on("down") ? mine.filter((l) => l.state === "down") : [];
  const next = on("none") ? startNext(mine) : [];
  const groups = byBrand(mine.filter((l) => inFilter(l, state)));
  const filters: (Filter | "")[] = ["", "work", "published", "none"];
  if (state === "down" || lines.some((l) => l.state === "down")) filters.push("down");

  return (
    // As wide as the design: on a very wide screen a row's name and its buttons stay near each other.
    <div className="flex max-w-320 flex-col gap-7">
      <div className="flex flex-wrap items-center gap-3">
        <div role="group" aria-label={copy.show} className="me-auto flex flex-wrap gap-2">
          {filters.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={state === f}
              onClick={() => choose({ state: f, brand })}
              className="border-admin-line-strong bg-admin-panel text-admin-ink hover:bg-admin-well aria-pressed:border-admin-ink aria-pressed:bg-admin-ink aria-pressed:text-admin-panel focus-visible:outline-admin-focus text-dense inline-flex min-h-11 items-center gap-2 rounded-full border px-4 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              {f === "" ? copy.all : copy.filters[f]}
              <span className="tabular-nums">{count(f).toLocaleString("en")}</span>
            </button>
          ))}
        </div>
        <label className="border-admin-line-strong bg-admin-panel focus-within:outline-admin-focus text-dense flex min-h-11 items-center gap-2 rounded-md border px-3 focus-within:outline-2 focus-within:outline-offset-2 max-sm:w-full">
          <Icon icon={Search} size="sm" className={QUIET} />
          <span className="sr-only">{copy.search}</span>
          <input
            type="search"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder={copy.search}
            className="placeholder:text-admin-ink-muted min-h-10 min-w-0 flex-1 bg-transparent outline-none"
          />
        </label>
        <NativeSelect
          label={copy.brand}
          value={brand}
          onChange={(e) => choose({ state, brand: e.target.value })}
          options={[
            { value: "", label: copy.allBrands },
            ...brands.map(([value, label]) => ({ value, label })),
          ]}
        />
      </div>

      {groups.length === 0 ? (
        <p role="status" className={`${PANEL} ${QUIET} px-4 py-4`}>
          {copy.nothing}
        </p>
      ) : null}
      {work.length > 0 ? (
        <Group id="finish" title={copy.finish.title} note={copy.finish.note}>
          <ul className={GRID}>
            {work.map((l) => (
              <ToFinish key={l.key} line={l} />
            ))}
          </ul>
        </Group>
      ) : null}
      {live.length > 0 ? (
        <Group
          id="published"
          title={copy.live.title}
          note={!hasVisits ? copy.live.open : since ? copy.live.since : copy.live.visits}
        >
          <Rows lines={live} />
        </Group>
      ) : null}
      {down.length > 0 ? (
        <Group id="down" title={copy.down.title} note={copy.down.note}>
          <Rows lines={down} />
        </Group>
      ) : null}
      {next.length > 0 ? (
        <Group id="next" title={copy.next.title} note={byUse ? copy.next.byUse : copy.next.byName}>
          <ul className={GRID}>
            {next.map((l) => (
              <ToStart key={l.key} line={l} byUse={byUse} />
            ))}
          </ul>
        </Group>
      ) : null}
      {groups.length > 0 ? (
        <Group id="brands" title={copy.brands.title}>
          {/* What was chosen or searched for is open; else only the first brand is. */}
          <ul className={PANEL} key={`${state} ${brand} ${search !== ""}`}>
            {groups.map((g, i) => (
              <OneBrand key={g.slug} group={g} open={i === 0 || brand !== "" || search !== ""} />
            ))}
          </ul>
        </Group>
      ) : null}
    </div>
  );
}

function Group({
  id,
  title,
  note,
  children,
}: {
  id: string;
  title: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={`brochures-${id}`} className="flex min-w-0 flex-col gap-3">
      <div>
        <h2 id={`brochures-${id}`} className="text-base font-semibold">
          {title}
        </h2>
        {note ? <p className={`${QUIET} text-dense`}>{note}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** A card's or a row's way on, into the current admin or to the published page: always a new tab. */
function Out({
  href,
  name,
  primary = false,
  wide = false,
  children,
}: {
  href: string;
  name: string;
  primary?: boolean;
  wide?: boolean;
  children: string;
}) {
  return (
    <Button
      asChild
      size="sm"
      variant={primary ? "primary" : "secondary"}
      className={`min-h-11 ${wide ? "flex-1" : ""}`}
    >
      <a href={href} {...NEW_TAB} aria-label={name}>
        {children}
      </a>
    </Button>
  );
}

function Edit({ line: l, primary = false }: { line: Line; primary?: boolean }) {
  if (!l.edit) return null;
  // Nothing is missing that the database can see: what is left is to look at it there, and publish.
  const label =
    l.work && l.lacks.length === 0 && l.edit.label === brochuresCopy.continue
      ? copy.check
      : l.edit.label;
  return (
    <Out
      href={l.edit.href}
      name={brochuresCopy.editOf(label, whose(l))}
      primary={primary}
      wide={primary}
    >
      {label}
    </Out>
  );
}

function Details({ line: l }: { line: Line }) {
  if (!l.pageHref) return null;
  return (
    <Button asChild size="sm" variant="secondary" className="min-h-11">
      <Link href={l.pageHref} aria-label={brochuresCopy.detailsOf(whose(l))}>
        {brochuresCopy.details}
      </Link>
    </Button>
  );
}

const Name = ({ line: l }: { line: Line }) => (
  <span className="flex min-w-0 flex-col">
    <b className="text-base font-semibold break-words">
      <NameLink name={l.name} href={l.carHref} inLine />
    </b>
    <span className={QUIET}>{where(l)}</span>
  </span>
);

function ToFinish({ line: l }: { line: Line }) {
  const left = leftWords(l.lacks);
  return (
    <li className={`${PANEL} flex flex-col`}>
      <CarPicture src={l.picture} cars={l.cars} label={l.name} />
      <div className="flex flex-1 flex-col gap-3 px-4 py-3">
        <Name line={l} />
        <div className="flex flex-col gap-2">
          {/* The words under it say the same. */}
          <span aria-hidden="true" className="flex gap-1">
            {BROCHURE_PARTS.map((p) => (
              <span
                key={p}
                className={`h-1.5 flex-1 rounded-full ${l.lacks.includes(p) ? "bg-admin-line-strong" : "bg-admin-success"}`}
              />
            ))}
          </span>
          <p>{left}</p>
          {l.lacks.length === 0 ? (
            <p className={`${QUIET} text-xs`}>{brochuresCopy.nothingFound}</p>
          ) : null}
          {l.detail ? <p className={`${QUIET} text-xs`}>{l.detail}</p> : null}
        </div>
        {l.edit || l.openHref || l.pageHref ? (
          <div className="mt-auto flex flex-wrap gap-2">
            <Edit line={l} primary />
            <Details line={l} />
            {l.openHref ? (
              <Out href={l.openHref} name={copy.seeLiveOf(whose(l))}>
                {copy.seeLive}
              </Out>
            ) : null}
          </div>
        ) : null}
      </div>
    </li>
  );
}

function stateWords(l: Line): string[] {
  const words = [
    l.work && brochuresCopy.newVersion,
    l.changed && brochuresCopy.changed,
    l.earlier && brochuresCopy.earlier,
  ].filter((w) => w !== false);
  return words.length > 0 || l.state !== "published" ? words : [copy.upToDate];
}

function Visits({ line: { visits, visitsHref, name } }: { line: Line }) {
  if (visits === null) return null;
  const figure = (
    <b className="text-base font-semibold tabular-nums">{visits.toLocaleString("en")}</b>
  );
  const word = <span className={QUIET}>{copy.visitWord(visits)}</span>;
  return visitsHref ? (
    <Link
      href={visitsHref}
      aria-label={brochuresCopy.visitsOf(visits.toLocaleString("en"), name)}
      className="admin-link inline-flex min-h-11 min-w-11 items-center gap-1"
    >
      {figure} {word}
    </Link>
  ) : (
    <span className="inline-flex min-h-11 items-center gap-1">
      {figure} {word}
    </span>
  );
}

const Rows = ({ lines }: { lines: Line[] }) => (
  <ul className={`${PANEL} divide-admin-line divide-y`}>
    {lines.map((l) => (
      <li key={l.key} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2">
        {/* The name beside it says which car it is. */}
        <span aria-hidden="true" className="w-22 shrink-0">
          <CarPicture src={l.picture} cars={l.cars} label="" className="rounded-md" />
        </span>
        <span className="min-w-0 flex-1 basis-44">
          <Name line={l} />
        </span>
        <span className={`${QUIET} flex flex-col sm:w-52`}>
          {stateWords(l).map((w) => (
            <span key={w}>{w}</span>
          ))}
        </span>
        <span className="sm:w-24">
          <Visits line={l} />
        </span>
        {/* One width, from the end: "Copy link" and "Open" stand under each other whatever is before them. */}
        <span
          className={`flex flex-wrap gap-2 lg:justify-end ${l.pageHref ? "lg:w-96" : "lg:w-72"}`}
        >
          <Details line={l} />
          {/* A new version is continued from its card above. */}
          {l.work ? null : <Edit line={l} />}
          {l.openHref ? (
            <>
              <CopyButton
                text={l.openHref}
                label={copy.copyLink}
                name={copy.copyLinkOf(whose(l))}
              />
              <Out href={l.openHref} name={brochuresCopy.openOf(whose(l))}>
                {brochuresCopy.open}
              </Out>
            </>
          ) : null}
        </span>
      </li>
    ))}
  </ul>
);

function ToStart({ line: l, byUse }: { line: Line; byUse: boolean }) {
  return (
    <li className={`${PANEL} flex flex-col`}>
      <CarPicture src={l.picture} cars={l.cars} label={l.name} />
      <div className="flex flex-1 flex-wrap items-center gap-3 px-4 py-3">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <Name line={l} />
          {byUse && l.used !== null ? (
            <span className="tabular-nums">{copy.used(l.used)}</span>
          ) : null}
        </span>
        <Edit line={l} />
      </div>
    </li>
  );
}

const DOT: Record<Filter, string> = {
  published: "bg-admin-success",
  work: "bg-admin-warning",
  down: "bg-admin-error",
  none: "bg-admin-line-strong",
};

function OneBrand({ group: g, open }: { group: BrandGroup; open: boolean }) {
  const share = (count: number) => ({ width: `${(100 * count) / g.lines.length}%` });
  const chip =
    "border-admin-line-strong flex min-h-11 items-center gap-2 rounded-md border px-3 py-1";
  return (
    <li className="border-admin-line border-b last:border-b-0">
      <details open={open} className="group">
        <summary className="hover:bg-admin-well focus-visible:outline-admin-focus flex min-h-13 cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 focus-visible:outline-2 focus-visible:-outline-offset-2 [&::-webkit-details-marker]:hidden">
          <Icon
            icon={ChevronRight}
            size="sm"
            className={`${QUIET} shrink-0 group-open:rotate-90`}
          />
          <b className="min-w-0 flex-1 basis-28 font-semibold break-words">{g.name}</b>
          {/* The words beside it say the same. */}
          <span
            aria-hidden="true"
            className="bg-admin-well flex h-2 max-w-64 flex-1 basis-40 overflow-hidden rounded-full"
          >
            <span className={DOT.published} style={share(g.published)} />
            <span className={DOT.work} style={share(g.work)} />
          </span>
          <span className={`${QUIET} tabular-nums sm:w-72`}>{copy.counts(g)}</span>
        </summary>
        <ul className="flex flex-wrap gap-2 px-4 pt-1 pb-4 sm:ps-12">
          {g.lines.map((l) => {
            const inside = (
              <>
                <span
                  aria-hidden="true"
                  className={`size-2 shrink-0 rounded-full ${DOT[l.state]}`}
                />
                <span>
                  <b className="font-semibold">{l.name}</b>{" "}
                  <span className={QUIET}>
                    {`${l.marketName}, ${copy.chip[l.state]}`}
                    {l.work && l.state === "published" ? `, ${copy.newVersion}` : ""}
                  </span>
                </span>
              </>
            );
            return (
              <li key={l.key}>
                {l.carHref ? (
                  <Link href={l.carHref} className={`${chip} hover:bg-admin-well`}>
                    {inside}
                  </Link>
                ) : (
                  <span className={chip}>{inside}</span>
                )}
              </li>
            );
          })}
        </ul>
      </details>
    </li>
  );
}
