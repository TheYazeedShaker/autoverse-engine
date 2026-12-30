"use client";

import { Button, CopyButton } from "@autoverse/ui";
import { Suspense, use, useId, useState, type ReactNode } from "react";
import { ROLE_LABELS } from "../../lib/auth/roles";
import Link from "../../components/link";
import { Badge } from "../leads/badge";
import type { BadgeTone } from "../leads/lead-words";
import { linksCopy as copy } from "./copy";
import {
  emailHref,
  heldBy,
  GROUPS,
  matches,
  maySend,
  shortUrl,
  stateOf,
  whatsAppHref,
  type Group,
  type OwnLinks,
  type StaffLink,
  type State,
  type Visits,
} from "./model";

// The links, by what they are for, with one search over all of them. A link that is down can't be copied or
// sent from here, and one for the team can't be sent.

const TONES: Record<State, BadgeTone> = {
  works: "success",
  unchecked: "neutral",
  password: "info",
  sign_in: "info",
  failing: "warning",
  offline: "neutral",
  hidden: "neutral",
};
const language = new Intl.DisplayNames("en", { type: "language" });
const number = new Intl.NumberFormat("en");
const roleNames = new Intl.ListFormat("en-GB");
const labels: Record<string, string> = ROLE_LABELS;
/** Said only to who may change links: nobody else is told that a link is for some. */
const seenBy = (roles: readonly string[]) => {
  const others = roles.filter((r) => r !== "superadmin").map((r) => labels[r] ?? r);
  return others.length > 0
    ? copy.onlyRoles(roleNames.format([copy.owner, ...others]))
    : copy.onlyOwner;
};
const BUTTON = "min-h-11 max-md:w-full";

export function LinkList({
  links,
  own,
  visits,
  top,
  checking,
  onEdit,
}: {
  links: readonly StaffLink[];
  /** Arrives after the list. */
  own: Promise<OwnLinks[]>;
  /** Arrives after the list; null: this person's page doesn't speak of visits. */
  visits: Promise<Visits | null>;
  /** Beside the search: when they were checked, and Add for who may. */
  top: ReactNode;
  /** A check is running: a link that has no answer yet says so. */
  checking: boolean;
  onEdit?: (link: StaffLink, opener: HTMLElement) => void;
}) {
  const [text, setText] = useState("");
  const found = links.filter((l) => matches(l, text));
  const id = useId();
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor={id} className="sr-only">
          {copy.search}
        </label>
        <input
          id={id}
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={copy.search}
          className="border-fg-muted bg-field text-on-field text-dense placeholder:text-on-field-muted focus-visible:outline-admin-focus min-h-11 w-full rounded-md border px-3 focus-visible:outline-2 focus-visible:outline-offset-2 md:w-80"
        />
        {top}
      </div>
      <p role="status" className="sr-only">
        {text ? `${found.length} / ${links.length}` : ""}
      </p>
      {found.length === 0 ? (
        <p className="admin-card border-admin-line text-admin-ink-muted text-dense rounded-lg border px-4 py-4">
          {links.length === 0 ? copy.none : copy.noMatch}
        </p>
      ) : null}
      {GROUPS.map((group) => {
        const mine = found.filter((l) => l.group === group);
        if (mine.length > 0)
          return (
            <GroupPanel key={group} group={group}>
              {mine.map((l) => (
                <Row key={l.id} link={l} visits={visits} checking={checking} onEdit={onEdit} />
              ))}
              {text ? null : (
                <Suspense>
                  <Own own={own} group={group} />
                </Suspense>
              )}
            </GroupPanel>
          );
        return text ? null : (
          <Suspense key={group}>
            <Only own={own} group={group} />
          </Suspense>
        );
      })}
    </>
  );
}

/** The brochures or the configurators: one line, leading to the page that has their links. */
function Own({ own, group }: { own: Promise<OwnLinks[]>; group: Group }) {
  return use(own)
    .filter((o) => o.group === group)
    .map((o) => (
      <li
        key={o.href}
        className="border-admin-line flex flex-wrap items-center gap-x-6 gap-y-2 border-t px-4 py-3"
      >
        <span className="min-w-0 flex-1 basis-64">
          <b className="block">{o.label}</b>
          <span className="text-admin-ink-muted">{o.note}</span>
        </span>
        <Button asChild size="sm" variant="secondary" className={BUTTON}>
          <Link href={o.href}>{o.go}</Link>
        </Button>
      </li>
    ));
}

/** A group with nothing but that line. */
function Only({ own, group }: { own: Promise<OwnLinks[]>; group: Group }) {
  return use(own).some((o) => o.group === group) ? (
    <GroupPanel group={group}>
      <Own own={own} group={group} />
    </GroupPanel>
  ) : null;
}

function Counted({ link, visits }: { link: StaffLink; visits: Promise<Visits | null> }) {
  const all = use(visits);
  if (!all) return null;
  const mine = link.countedAs ? all[link.countedAs] : undefined;
  if (!mine) return link.offline ? null : copy.notCounted;
  return (
    <>
      <Link
        href={mine.href}
        className="admin-link text-dense inline-flex min-h-11 items-center tabular-nums"
      >
        {copy.visits(number.format(mine.count), mine.count)}
      </Link>{" "}
      <span className="md:block">{copy.visitsNote}</span>
    </>
  );
}

function GroupPanel({ group, children }: { group: Group; children: ReactNode }) {
  const id = useId();
  const note = copy.groupNotes[group];
  return (
    <section
      aria-labelledby={id}
      className="admin-card border-admin-line text-dense min-w-0 rounded-lg border"
    >
      <div className="flex min-h-11 flex-wrap items-baseline gap-x-2 px-4 pt-3 pb-2">
        <h2 id={id} className="font-semibold">
          {copy.groups[group]}
        </h2>
        {note ? <span className="text-admin-ink-muted text-xs">{note}</span> : null}
      </div>
      <ul>{children}</ul>
    </section>
  );
}

function Row({
  link: l,
  visits,
  checking,
  onEdit,
}: {
  link: StaffLink;
  visits: Promise<Visits | null>;
  checking: boolean;
  onEdit?: (link: StaffLink, opener: HTMLElement) => void;
}) {
  const state = stateOf(l);
  const held = heldBy(l);
  const languages = l.languages.map((code) => language.of(code) ?? code).join(", ");
  const out = (href: string, label: string, className = BUTTON) => (
    <Button asChild size="sm" variant="secondary" className={className}>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${copy.nameOf(label, l.name)} (${copy.newTab})`}
      >
        {label}
      </a>
    </Button>
  );
  return (
    <li className="border-admin-line flex flex-wrap items-center gap-x-6 gap-y-3 border-t px-4 py-3">
      <div className="min-w-0 flex-1 basis-72">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {l.offline ? (
            <b>{l.name}</b>
          ) : (
            <a
              href={l.url}
              target="_blank"
              rel="noopener noreferrer"
              className="admin-link inline-flex min-h-11 items-center font-semibold md:hidden"
            >
              {l.name}
              <span className="sr-only"> ({copy.newTab})</span>
            </a>
          )}
          {l.offline ? null : <b className="max-md:hidden">{l.name}</b>}
          <Badge tone={TONES[state]}>
            {state === "unchecked" && checking ? copy.checking : copy.states[state]}
          </Badge>
        </p>
        <p>{l.purpose}</p>
        <p className="text-admin-ink-muted text-xs wrap-anywhere">
          {[copy.audience(l.audience), languages, shortUrl(l.url)].filter(Boolean).join(" · ")}
        </p>
        {held ? (
          <p className="text-admin-warning text-xs font-semibold">{copy.hold[held]}</p>
        ) : null}
        {l.roles ? <p className="text-admin-ink-muted text-xs">{seenBy(l.roles)}</p> : null}
        {maySend(l) && l.access === "password" ? (
          <p className="text-admin-ink-muted text-xs">{copy.password}</p>
        ) : null}
      </div>
      <p className="text-admin-ink-muted w-32 text-xs max-md:w-full md:text-end">
        <Suspense>
          <Counted link={l} visits={visits} />
        </Suspense>
      </p>
      <div className="grid grid-cols-3 gap-2 max-md:w-full md:flex md:w-[25.5rem] md:justify-end">
        {held ? null : (
          <CopyButton
            text={l.url}
            label={copy.copy}
            name={copy.nameOf(copy.copy, l.name)}
            className="max-md:w-full"
          />
        )}
        {l.offline ? null : out(l.url, copy.open, "min-h-11 max-md:hidden")}
        {maySend(l) ? (
          <>
            {out(whatsAppHref(l), copy.whatsapp)}
            {out(emailHref(l), copy.email)}
          </>
        ) : null}
        {onEdit ? (
          <Button
            size="sm"
            variant="ghost"
            className={BUTTON}
            aria-label={copy.nameOf(copy.edit, l.name)}
            onClick={(e) => onEdit(l, e.currentTarget)}
          >
            {copy.edit}
          </Button>
        ) : null}
      </div>
    </li>
  );
}
